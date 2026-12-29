//! `FFmpeg` separates ICY metadata from MP3 frames; the bundled curl backend does not.
use super::core::PlayerCore;
use base64::Engine;
use std::path::PathBuf;
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};

pub fn live_resume_index(state: &super::snapshot::PlaybackSnapshot) -> Option<i64> {
    (state.network == Some(true)
        && state.seekable == Some(false)
        && state.pause
        && state.playlist_index >= 0)
        .then_some(state.playlist_index)
}

pub fn prepare_icy_backend(app: &AppHandle, window: &str) -> Result<(), String> {
    let ca_file = native_ca_file(app)?;
    let backend = super::session::core(app);
    backend.set_property("http-header-fields", &serde_json::json!(""), window)?;
    backend.set_property("http-proxy", &serde_json::json!(""), window)?;
    app.state::<super::state::PlayerHost>()
        .reset_stream_options();
    backend.set_property(
        "tls-ca-file",
        &serde_json::json!(ca_file.to_string_lossy()),
        window,
    )?;
    backend.set_property("tls-verify", &serde_json::json!(true), window)?;
    backend.set_property("curl-enabled", &serde_json::json!(false), window)
}

pub fn needs_icy_backend(files: &[String]) -> bool {
    files.iter().any(|file| {
        let lower = file.to_ascii_lowercase();
        let path = std::path::Path::new(&lower);
        lower.starts_with("http://")
            || lower.starts_with("https://")
            || path.extension().is_some_and(|ext| {
                ext.eq_ignore_ascii_case("m3u") || ext.eq_ignore_ascii_case("m3u8")
            })
    })
}

/// Export the same native trust roots already used by the app, not an insecure TLS override.
/// Called on the player worker, once per process; no network or private keys are involved.
pub fn native_ca_file(app: &AppHandle) -> Result<PathBuf, String> {
    static CA_FILE: OnceLock<Result<PathBuf, String>> = OnceLock::new();
    CA_FILE
        .get_or_init(|| {
            let roots = rustls_native_certs::load_native_certs();
            if roots.certs.is_empty() {
                return Err("no system trust roots available for media playback".into());
            }
            let mut pem = String::new();
            for root in roots.certs {
                pem.push_str("-----BEGIN CERTIFICATE-----\n");
                let encoded = base64::engine::general_purpose::STANDARD.encode(root.as_ref());
                for line in encoded.as_bytes().chunks(64) {
                    pem.push_str(std::str::from_utf8(line).map_err(|error| error.to_string())?);
                    pem.push('\n');
                }
                pem.push_str("-----END CERTIFICATE-----\n");
                if pem.len() > 8 * 1024 * 1024 {
                    return Err("system trust root bundle exceeds media playback limit".into());
                }
            }
            let dir = app
                .path()
                .app_cache_dir()
                .map_err(|error| error.to_string())?;
            std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
            let path = dir.join("player-system-roots.pem");
            std::fs::write(&path, pem).map_err(|error| error.to_string())?;
            Ok(path)
        })
        .clone()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_paused_live_source_reconnects_on_play() {
        let mut state = super::super::snapshot::PlaybackSnapshot {
            network: Some(true),
            seekable: Some(false),
            pause: true,
            playlist_index: 2,
            ..Default::default()
        };
        assert_eq!(live_resume_index(&state), Some(2));
        state.pause = false;
        assert_eq!(live_resume_index(&state), None);
        state.pause = true;
        state.seekable = Some(true);
        assert_eq!(live_resume_index(&state), None);
        state.seekable = Some(false);
        state.network = Some(false);
        assert_eq!(live_resume_index(&state), None);
    }

    #[test]
    fn generic_network_and_playlist_opens_use_icy_capable_io() {
        for path in [
            "https://radio.example/live",
            "http://radio.example/live",
            "C:/radio.M3U",
            "C:/live.m3u8",
        ] {
            assert!(needs_icy_backend(&[path.into()]));
        }
        assert!(!needs_icy_backend(&["C:/episode.mkv".into()]));
    }
}
