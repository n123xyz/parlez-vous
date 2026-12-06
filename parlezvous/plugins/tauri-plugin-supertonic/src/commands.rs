use tauri::{AppHandle, command, Runtime, State, Manager};
use std::sync::Mutex;
use crate::models::*;
use crate::Result;
use crate::SupertonicExt;
use crate::helper::{load_text_to_speech, load_voice_style, TextToSpeech};

pub struct SupertonicState {
    pub tts: std::sync::Arc<Mutex<Option<TextToSpeech>>>,
}

impl Default for SupertonicState {
    fn default() -> Self {
        Self { tts: std::sync::Arc::new(Mutex::new(None)) }
    }
}

#[command]
pub(crate) async fn is_supertonic_ready<R: Runtime>(
    app: AppHandle<R>,
) -> Result<IsSupertonicReadyResponse> {
    let app_data_dir = app.path().app_local_data_dir().map_err(|e| crate::Error::Io(std::io::Error::new(std::io::ErrorKind::NotFound, e.to_string())))?;
    let req = IsSupertonicReadyRequest {
        app_data_dir: app_data_dir.to_string_lossy().to_string(),
    };
    app.supertonic().is_supertonic_ready(req)
}

#[command]
pub(crate) async fn download_supertonic_models<R: Runtime>(
    app: AppHandle<R>,
    mut payload: DownloadSupertonicRequest,
) -> Result<DownloadSupertonicResponse> {
    let app_data_dir = app.path().app_local_data_dir().map_err(|e| crate::Error::Io(std::io::Error::new(std::io::ErrorKind::NotFound, e.to_string())))?;
    payload.model_path = app_data_dir.to_string_lossy().to_string();
    app.supertonic().download_supertonic_models(payload)
}

#[command]
pub async fn generate_supertonic_tts<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, SupertonicState>,
    payload: GenerateTtsRequest,
) -> Result<GenerateTtsResponse> {
    println!(
        "[Supertonic] generate_supertonic_tts lang='{}', style='{}', len={}",
        payload.lang,
        payload.voice_style,
        payload.text.len()
    );
    let tts_arc = state.tts.clone();
    let app_data_dir = app.path().app_local_data_dir().map_err(|e| crate::Error::Io(std::io::Error::new(std::io::ErrorKind::NotFound, e.to_string())))?;
    
    let res = tokio::task::spawn_blocking(move || {
        let mut tts_guard = tts_arc.lock().unwrap();

        let model_dir = app_data_dir.join("onnx");
        let style_path = app_data_dir.join(&payload.voice_style);

        if tts_guard.is_none() {
            if !model_dir.join("tts.json").exists() {
                return Err(crate::Error::Io(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "Supertonic voice models are not downloaded yet. Open Settings → On-Device Voice Engine (Supertonic TTS) and click Download Models."
                )));
            }

            #[cfg(not(target_os = "android"))]
            {
                let dylib_name = crate::desktop::desktop_ort_dylib_name();
                let local_lib = app_data_dir.join("lib").join(dylib_name);
                let chosen = std::env::var("ORT_DYLIB_PATH")
                    .ok()
                    .filter(|p| !p.trim().is_empty() && std::path::Path::new(p).is_file())
                    .map(std::path::PathBuf::from)
                    .or_else(|| if local_lib.is_file() { Some(local_lib) } else { None })
                    .unwrap_or_else(|| std::path::PathBuf::from(dylib_name));

                println!("[Supertonic] Loading ONNX Runtime from {:?}", chosen);
                let builder = ort::init_from(&chosen).map_err(|e| {
                    crate::Error::Io(std::io::Error::new(
                        std::io::ErrorKind::NotFound,
                        format!(
                            "Could not load {:?}. Install ONNX Runtime (e.g. `sudo apt install libonnxruntime-dev`) or set ORT_DYLIB_PATH. ({})",
                            chosen, e
                        ),
                    ))
                })?;
                let _ = builder.with_name("supertonic-tts").commit();
                println!("[Supertonic] Loaded ONNX Runtime from {:?}", chosen);
            }
            #[cfg(target_os = "android")]
            {
                let _ = ort::init().with_name("supertonic-tts").commit();
            }

            let model_dir_str = model_dir.to_string_lossy().to_string();
            
            let tts = load_text_to_speech(&model_dir_str, true, true, 4, 1)
                .map_err(|e| crate::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
                
            *tts_guard = Some(tts);
        }

        let tts = tts_guard.as_mut().unwrap();
        let style = load_voice_style(&[style_path.to_string_lossy().to_string()], false)
            .map_err(|e| crate::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;

        let final_lang = crate::helper::normalize_lang_code(&payload.lang);
        if !crate::helper::is_valid_lang(&final_lang) {
            return Err(crate::Error::Io(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                format!("Unsupported language by Supertonic: {}", payload.lang)
            )));
        }

        let (wav_data, _dur) = tts.call(
            &payload.text,
            &final_lang,
            &style,
            payload.steps as usize,
            payload.speed,
            0.1,
            |_curr, _total, _chunk| true,
        ).map_err(|e| crate::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;

        let mut pcm_data = Vec::with_capacity(wav_data.len() * 2);
        for &sample in &wav_data {
            let clamped = sample.max(-1.0).min(1.0);
            let val = (clamped * 32767.0) as i16;
            pcm_data.extend_from_slice(&val.to_le_bytes());
        }

        println!(
            "[Supertonic] Synthesized {} PCM bytes ({} Hz)",
            pcm_data.len(),
            tts.sample_rate
        );

        Ok(GenerateTtsResponse {
            audio_bytes: pcm_data,
            sample_rate: tts.sample_rate as u32,
        })
    }).await.unwrap_or_else(|e| Err(crate::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))));

    if let Err(ref e) = res {
        eprintln!("[Supertonic] TTS error: {}", e);
    }
    res
}

#[command]
pub async fn purge_supertonic_models<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, SupertonicState>,
) -> Result<()> {
    if let Ok(mut guard) = state.tts.lock() {
        *guard = None;
    }
    let app_data_dir = app.path().app_local_data_dir().map_err(|e| crate::Error::Io(std::io::Error::new(std::io::ErrorKind::NotFound, e.to_string())))?;
    let req = IsSupertonicReadyRequest {
        app_data_dir: app_data_dir.to_string_lossy().to_string(),
    };
    app.supertonic().purge_supertonic_models(req)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn test_local_supertonic_synthesis_if_models_present() {
        let home = std::env::var("HOME").unwrap_or_default();
        let app_dir = PathBuf::from(home).join(".local/share/com.user.parlezvous");
        let model_dir = app_dir.join("onnx");
        let style_path = app_dir.join("voice_styles/F3.json");
        if !model_dir.join("tts.json").exists() || !style_path.exists() {
            println!("Skipping: local models not present");
            return;
        }

        let dylib = crate::desktop::desktop_ort_dylib_name();
        let builder = ort::init_from(dylib).expect("failed to load libonnxruntime.so");
        let _ = builder.with_name("supertonic-test").commit();

        let mut tts = load_text_to_speech(model_dir.to_str().unwrap(), true, true, 4, 1)
            .expect("failed to load TTS models");
        let style = load_voice_style(&[style_path.to_str().unwrap().to_string()], false)
            .expect("failed to load voice style");

        let (wav, _dur) = tts
            .call("Привет, как дела?", "ru", &style, 6, 1.0, 0.1, |_, _, _| true)
            .expect("TTS synthesis failed");
        let max_amp = wav.iter().fold(0.0f32, |a, &b| a.max(b.abs()));
        println!(
            "Synthesized {} samples at {} Hz, max_amp={:.4}",
            wav.len(),
            tts.sample_rate,
            max_amp
        );
        assert!(!wav.is_empty());
        assert!(max_amp > 0.01, "Audio was silent!");
    }
}
