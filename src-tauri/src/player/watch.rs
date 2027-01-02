//! Shared watch keys and persisted playback positions.
use crate::app_db;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

pub(crate) const WATCH_NAMESPACE: &str = "player";
const WATCH_KEY_PREFIX: &str = "watch:";
const MAX_KEY_LEN: usize = 512;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchState {
    pub position: f64,
    pub duration: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audio_delay: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sub_delay: Option<f64>,
    pub updated_at: i64,
}

pub(crate) fn watch_key(path: &str) -> String {
    format!("{WATCH_KEY_PREFIX}{path}")
}

pub fn load(app: &AppHandle, path: &str) -> Option<WatchState> {
    let key = watch_key(path);
    if key.len() > MAX_KEY_LEN {
        return None;
    }
    let payload = app_db::read_cached_payload(app, WATCH_NAMESPACE, &key).ok()??;
    serde_json::from_str(&payload).ok()
}

#[tauri::command]
pub async fn player_load_watch(app: AppHandle, path: String) -> Result<Option<WatchState>, String> {
    tokio::task::spawn_blocking(move || load(&app, &path))
        .await
        .map_err(|_| "Не удалось прочитать позицию воспроизведения".into())
}
