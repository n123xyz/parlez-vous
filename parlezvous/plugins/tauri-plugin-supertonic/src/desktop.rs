use serde::de::DeserializeOwned;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{plugin::PluginApi, AppHandle, Emitter, Runtime};

use crate::models::*;

const SUPERTONIC_REPO_URL: &str = "https://huggingface.co/Supertone/supertonic-3/resolve/main";

const REQUIRED_FILES: &[&str] = &[
  "onnx/duration_predictor.onnx",
  "onnx/text_encoder.onnx",
  "onnx/tts.json",
  "onnx/unicode_indexer.json",
  "onnx/vector_estimator.onnx",
  "onnx/vocoder.onnx",
  "voice_styles/F1.json",
];

const ALL_DOWNLOAD_FILES: &[&str] = &[
  "onnx/duration_predictor.onnx",
  "onnx/text_encoder.onnx",
  "onnx/tts.json",
  "onnx/unicode_indexer.json",
  "onnx/vector_estimator.onnx",
  "onnx/vocoder.onnx",
  "voice_styles/F1.json",
  "voice_styles/F2.json",
  "voice_styles/F3.json",
  "voice_styles/F4.json",
  "voice_styles/F5.json",
  "voice_styles/M1.json",
  "voice_styles/M2.json",
  "voice_styles/M3.json",
  "voice_styles/M4.json",
  "voice_styles/M5.json",
];

pub fn desktop_ort_dylib_name() -> &'static str {
  #[cfg(target_os = "macos")]
  {
    "libonnxruntime.dylib"
  }
  #[cfg(target_os = "windows")]
  {
    "onnxruntime.dll"
  }
  #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
  {
    "libonnxruntime.so"
  }
}

pub fn init<R: Runtime, C: DeserializeOwned>(
  app: &AppHandle<R>,
  _api: PluginApi<R, C>,
) -> crate::Result<Supertonic<R>> {
  Ok(Supertonic {
    app: app.clone(),
    is_downloading: Arc::new(AtomicBool::new(false)),
  })
}

/// Access to the supertonic APIs on desktop.
pub struct Supertonic<R: Runtime> {
  app: AppHandle<R>,
  is_downloading: Arc<AtomicBool>,
}

fn file_is_ready(base: &Path, rel: &str) -> bool {
  let path = base.join(rel);
  match std::fs::metadata(&path) {
    Ok(meta) => meta.is_file() && meta.len() > 0,
    Err(_) => false,
  }
}

impl<R: Runtime> Supertonic<R> {
  pub fn is_supertonic_ready(
    &self,
    payload: IsSupertonicReadyRequest,
  ) -> crate::Result<IsSupertonicReadyResponse> {
    let base = PathBuf::from(&payload.app_data_dir);
    let exists = REQUIRED_FILES.iter().all(|rel| file_is_ready(&base, rel));
    let is_downloading = self.is_downloading.load(Ordering::SeqCst);
    Ok(IsSupertonicReadyResponse {
      exists,
      is_downloading,
    })
  }

  pub fn purge_supertonic_models(
    &self,
    payload: IsSupertonicReadyRequest,
  ) -> crate::Result<()> {
    let app_data_dir = PathBuf::from(payload.app_data_dir);
    let _ = std::fs::remove_dir_all(app_data_dir.join("onnx"));
    let _ = std::fs::remove_dir_all(app_data_dir.join("voice_styles"));
    Ok(())
  }

  pub fn download_supertonic_models(
    &self,
    payload: DownloadSupertonicRequest,
  ) -> crate::Result<DownloadSupertonicResponse> {
    if self
      .is_downloading
      .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
      .is_err()
    {
      return Ok(DownloadSupertonicResponse { success: true });
    }

    let app = self.app.clone();
    let is_downloading = self.is_downloading.clone();
    let base_dir = PathBuf::from(payload.model_path);
    let token = payload.token.filter(|t| !t.trim().is_empty());

    tauri::async_runtime::spawn(async move {
      let result = download_all_files(&app, &base_dir, token.as_deref()).await;
      is_downloading.store(false, Ordering::SeqCst);

      match result {
        Ok(()) => {
          let _ = app.emit(
            "supertonic_download_progress",
            serde_json::json!({
              "downloaded": 100,
              "total": 100,
              "state": "SUCCEEDED"
            }),
          );
        }
        Err(err) => {
          log::error!("[Supertonic] Desktop download failed: {}", err);
          eprintln!("[Supertonic] Desktop download failed: {}", err);
          let _ = app.emit(
            "supertonic_download_progress",
            serde_json::json!({
              "downloaded": 0,
              "total": 100,
              "state": "FAILED",
              "error": err
            }),
          );
        }
      }
    });

    Ok(DownloadSupertonicResponse { success: true })
  }
}

async fn download_all_files<R: Runtime>(
  app: &AppHandle<R>,
  base_dir: &Path,
  token: Option<&str>,
) -> Result<(), String> {
  use futures_util::StreamExt;
  use tokio::io::AsyncWriteExt;

  let client = reqwest::Client::builder()
    .redirect(reqwest::redirect::Policy::none())
    .build()
    .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

  let total_files = ALL_DOWNLOAD_FILES.len() as u64;

  for (idx, rel_path) in ALL_DOWNLOAD_FILES.iter().enumerate() {
    let target_path = base_dir.join(rel_path);
    if let Some(parent) = target_path.parent() {
      tokio::fs::create_dir_all(parent)
        .await
        .map_err(|e| format!("Failed to create dir {:?}: {}", parent, e))?;
    }

    if file_is_ready(base_dir, rel_path) {
      let overall = (((idx as u64) + 1) * 100) / total_files;
      let _ = app.emit(
        "supertonic_download_progress",
        serde_json::json!({ "downloaded": overall.min(99), "total": 100 }),
      );
      continue;
    }

    let mut current_url = format!("{}/{}", SUPERTONIC_REPO_URL, rel_path);
    let mut response = None;

    for _ in 0..8 {
      let mut req = client.get(&current_url);
      if let Some(tok) = token {
        if current_url.contains("huggingface.co") {
          req = req.header("Authorization", format!("Bearer {}", tok));
        }
      }

      let res = req
        .send()
        .await
        .map_err(|e| format!("Network error fetching {}: {}", rel_path, e))?;

      if res.status().is_redirection() {
        let loc = res
          .headers()
          .get(reqwest::header::LOCATION)
          .and_then(|v| v.to_str().ok())
          .ok_or_else(|| format!("Redirect without Location header for {}", rel_path))?;

        current_url = if loc.starts_with("http://") || loc.starts_with("https://") {
          loc.to_string()
        } else {
          let parsed = reqwest::Url::parse(&current_url)
            .map_err(|e| format!("Invalid URL {}: {}", current_url, e))?;
          parsed
            .join(loc)
            .map_err(|e| format!("Failed to resolve redirect {}: {}", loc, e))?
            .to_string()
        };
        continue;
      }

      if !res.status().is_success() {
        return Err(format!("HTTP {} while downloading {}", res.status(), rel_path));
      }

      response = Some(res);
      break;
    }

    let res = response.ok_or_else(|| format!("Too many redirects for {}", rel_path))?;
    let content_len = res.content_length().unwrap_or(0);

    if rel_path.ends_with(".onnx") && content_len > 0 && content_len < 300 {
      return Err(format!(
        "Downloaded {} looks like a Git LFS pointer ({} bytes). Check network or HuggingFace token.",
        rel_path, content_len
      ));
    }

    let tmp_path = target_path.with_extension("tmp");
    let mut file = tokio::fs::File::create(&tmp_path)
      .await
      .map_err(|e| format!("Failed to create {:?}: {}", tmp_path, e))?;

    let mut downloaded_bytes: u64 = 0;
    let mut last_emitted_pct: u64 = 0;
    let mut stream = res.bytes_stream();

    while let Some(chunk_res) = stream.next().await {
      let chunk = chunk_res.map_err(|e| format!("Stream error on {}: {}", rel_path, e))?;
      file
        .write_all(&chunk)
        .await
        .map_err(|e| format!("Write error on {}: {}", rel_path, e))?;
      downloaded_bytes += chunk.len() as u64;

      let base_pct = ((idx as u64) * 100) / total_files;
      let file_pct = if content_len > 0 {
        ((downloaded_bytes * 100) / content_len) / total_files
      } else {
        0
      };
      let overall = (base_pct + file_pct).min(99);
      if overall > last_emitted_pct {
        last_emitted_pct = overall;
        let _ = app.emit(
          "supertonic_download_progress",
          serde_json::json!({ "downloaded": overall, "total": 100 }),
        );
      }
    }

    file
      .flush()
      .await
      .map_err(|e| format!("Flush error on {}: {}", rel_path, e))?;
    drop(file);

    if content_len > 0 && downloaded_bytes < content_len {
      let _ = tokio::fs::remove_file(&tmp_path).await;
      return Err(format!(
        "Incomplete download for {} ({}/{} bytes)",
        rel_path, downloaded_bytes, content_len
      ));
    }

    tokio::fs::rename(&tmp_path, &target_path)
      .await
      .map_err(|e| format!("Failed to finalize {}: {}", rel_path, e))?;
  }

  Ok(())
}
