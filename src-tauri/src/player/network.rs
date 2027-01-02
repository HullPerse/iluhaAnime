use base64::Engine;
use std::path::PathBuf;
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};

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
