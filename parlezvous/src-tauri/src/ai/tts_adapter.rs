use async_trait::async_trait;
use tauri::{AppHandle, Manager, Runtime};

#[async_trait]
pub trait TtsProvider: Send + Sync {
    async fn generate_tts(&self, text: &str, language: &str, voice: &str, speed: f32) -> Result<Vec<u8>, String>;
}

pub struct SupertonicTtsAdapter<R: Runtime> {
    app_handle: AppHandle<R>,
}

impl<R: Runtime> SupertonicTtsAdapter<R> {
    pub fn new(app_handle: AppHandle<R>) -> Self {
        Self { app_handle }
    }
}

#[async_trait]
impl<R: Runtime> TtsProvider for SupertonicTtsAdapter<R> {
    async fn generate_tts(&self, text: &str, language: &str, _voice: &str, speed: f32) -> Result<Vec<u8>, String> {
        let state = self.app_handle.state::<tauri_plugin_supertonic::commands::SupertonicState>();
        let app_state = self.app_handle.state::<crate::AppState>();
        
        let settings = crate::services::settings::get_settings(app_state.db.clone())
            .map_err(|e| format!("Failed to get settings: {}", e))?;
            
        let payload = tauri_plugin_supertonic::GenerateTtsRequest {
            text: text.to_string(),
            lang: language.to_string(),
            speed,
            steps: 10,
            voice_style: settings.supertonic_voice_style,
        };

        let response = tauri_plugin_supertonic::commands::generate_supertonic_tts(
            self.app_handle.clone(),
            state,
            payload
        ).await.map_err(|e| format!("Supertonic TTS generation failed: {:?}", e))?;

        Ok(response.audio_bytes)
    }
}
