//! Network options shared by the native media entry points.
use crate::scrapers::clients::proxy_with_remote_dns;
use std::collections::BTreeMap;

pub fn header_fields(headers: &BTreeMap<String, String>) -> String {
    headers
        .iter()
        .filter_map(|(name, value)| {
            let name = name.trim();
            let value = value.trim();
            if name.is_empty() || value.is_empty() {
                return None;
            }
            let bad = |text: &str| text.contains(['\r', '\n', ',']);
            if bad(name) || name.contains(':') || bad(value) {
                return None;
            }
            Some(format!("{name}: {value}"))
        })
        .collect::<Vec<_>>()
        .join(",")
}

/// Preserve the proxy's DNS policy for the libcurl network backend.
/// `socks5` must become `socks5h` so hostnames are resolved by the proxy, not
/// by mpv's local resolver. Otherwise an HTTP client and the player can behave
/// differently on the same setting.
pub fn mpv_proxy(url: &str) -> String {
    proxy_with_remote_dns(url.trim().to_string())
}
