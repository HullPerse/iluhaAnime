use futures::StreamExt;
use serde::Serialize;
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};

const SCRAPER_MIN_INTERVAL: Duration = Duration::from_millis(250);
fn env_limit(name: &str, default: usize) -> usize {
    std::env::var(name)
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(default)
}
static SCRAPER_CONCURRENCY: LazyLock<tokio::sync::Semaphore> =
    LazyLock::new(|| tokio::sync::Semaphore::new(env_limit("ILUHA_SCRAPER_CONCURRENCY", 4)));
static SCRAPER_LAST_REQUEST: LazyLock<tokio::sync::Mutex<Instant>> =
    LazyLock::new(|| tokio::sync::Mutex::new(Instant::now()));
pub async fn acquire_scraper_slot() -> Result<tokio::sync::SemaphorePermit<'static>, String> {
    let permit = SCRAPER_CONCURRENCY
        .acquire()
        .await
        .map_err(|_| "Scraper resource manager is closed".to_string())?;
    let mut last_request = SCRAPER_LAST_REQUEST.lock().await;
    let elapsed = last_request.elapsed();
    if elapsed < SCRAPER_MIN_INTERVAL {
        tokio::time::sleep(SCRAPER_MIN_INTERVAL.saturating_sub(elapsed)).await;
    }
    *last_request = Instant::now();
    drop(last_request);
    Ok(permit)
}

#[derive(Debug, Serialize)]
pub struct NyaaItem {
    pub title: String,
    pub magnet: String,
    pub torrent: String,
    pub size: String,
    pub seeders: u32,
    pub leechers: u32,
    pub category: String,
    pub link: String,
    pub website: String,
    pub date: String,
}

#[derive(Clone, Debug)]
pub struct Ipv4FirstResolver;

impl reqwest::dns::Resolve for Ipv4FirstResolver {
    fn resolve(&self, name: reqwest::dns::Name) -> reqwest::dns::Resolving {
        Box::pin(async move {
            let host = name.as_str().to_string();
            let mut addrs: Vec<SocketAddr> =
                tokio::net::lookup_host((host.as_str(), 0)).await?.collect();
            addrs.sort_by_key(|addr| !matches!(addr, SocketAddr::V4(_)));
            let addrs: reqwest::dns::Addrs = Box::new(addrs.into_iter());
            Ok(addrs)
        })
    }
}

pub fn resolve_proxy(proxy: Option<String>, proxy_camel: Option<String>) -> Option<String> {
    proxy
        .or(proxy_camel)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(proxy_with_remote_dns)
}

pub fn proxy_with_remote_dns(proxy: String) -> String {
    let Some((scheme, rest)) = proxy.split_once("://") else {
        return proxy;
    };
    let remote_scheme = match scheme.to_ascii_lowercase().as_str() {
        "socks5" => "socks5h",
        "socks4" => "socks4a",
        _ => return proxy,
    };
    format!("{remote_scheme}://{rest}")
}

pub fn build_client_inner(
    timeout_secs: u64,
    no_redirect: bool,
    http1_only: bool,
    user_agent: &str,
    proxy: Option<&str>,
) -> Result<reqwest::Client, String> {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert(
        reqwest::header::ACCEPT,
        reqwest::header::HeaderValue::from_static(
            "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        ),
    );
    headers.insert(
        reqwest::header::ACCEPT_LANGUAGE,
        reqwest::header::HeaderValue::from_static("ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7"),
    );
    headers.insert(
        reqwest::header::HeaderName::from_static("upgrade-insecure-requests"),
        reqwest::header::HeaderValue::from_static("1"),
    );
    headers.insert(
        reqwest::header::HeaderName::from_static("sec-fetch-dest"),
        reqwest::header::HeaderValue::from_static("document"),
    );
    headers.insert(
        reqwest::header::HeaderName::from_static("sec-fetch-mode"),
        reqwest::header::HeaderValue::from_static("navigate"),
    );
    headers.insert(
        reqwest::header::HeaderName::from_static("sec-fetch-site"),
        reqwest::header::HeaderValue::from_static("none"),
    );

    let mut builder = reqwest::Client::builder()
        .user_agent(user_agent)
        .timeout(std::time::Duration::from_secs(timeout_secs))
        .connect_timeout(std::time::Duration::from_secs(10))
        .dns_resolver(Arc::new(Ipv4FirstResolver))
        .default_headers(headers);
    if let Some(url) = proxy {
        let proxy = reqwest::Proxy::all(url).map_err(|_| "Invalid proxy URL".to_string())?;
        builder = builder.proxy(proxy);
    }
    if no_redirect {
        builder = builder.redirect(reqwest::redirect::Policy::none());
    }
    if http1_only {
        builder = builder.http1_only();
    }
    builder.build().map_err(|e| format!("Client error: {e}"))
}

pub fn build_client(proxy: Option<&str>) -> Result<reqwest::Client, String> {
    build_client_inner(
    30,
    false,
    false,
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    proxy,
  )
}

pub fn build_nyaa_client(proxy: Option<&str>) -> Result<reqwest::Client, String> {
    build_client_inner(
    90,
    false,
    false,
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    proxy,
  )
}

pub fn build_no_redirect_client(proxy: Option<&str>) -> Result<reqwest::Client, String> {
    build_client_inner(
    30,
    true,
    true,
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    proxy,
  )
}

pub const RUTRACKER_DEFAULT_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

pub fn build_rutracker_client(proxy: Option<&str>) -> Result<reqwest::Client, String> {
    build_rutracker_client_with_ua(RUTRACKER_DEFAULT_UA, proxy)
}
pub fn build_rutracker_client_with_ua(
    user_agent: &str,
    proxy: Option<&str>,
) -> Result<reqwest::Client, String> {
    build_client_inner(30, false, true, user_agent, proxy)
}
pub fn build_nekobt_client(proxy: Option<&str>) -> Result<reqwest::Client, String> {
    build_client_inner(30, false, false, "iluhaAnime/1.0", proxy)
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn fetch_torrent_bytes(
    url: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<u8>, String> {
    const MAX_TORRENT_BYTES: u64 = 64 * 1024 * 1024;
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let client = build_nyaa_client(proxy.as_deref())?;
    let _slot = acquire_scraper_slot().await?;
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Download returned HTTP {}", resp.status().as_u16()));
    }
    if let Some(len) = resp.content_length() {
        if len > MAX_TORRENT_BYTES {
            return Err("Torrent file too large".to_string());
        }
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Read error: {e}"))?
        .to_vec();
    if bytes.len() as u64 > MAX_TORRENT_BYTES {
        return Err("Torrent file too large".to_string());
    }

    if crate::bencode::extract_info_hash(&bytes).is_err() {
        return Err("Downloaded content is not a valid .torrent file".to_string());
    }

    Ok(bytes)
}

pub const MAX_SEARCH_RESPONSE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug)]
pub enum CappedBodyError {
    TooLarge,
    Read(String),
}

pub async fn read_body_capped(
    response: reqwest::Response,
    max_bytes: usize,
) -> Result<Vec<u8>, CappedBodyError> {
    let max_u64 = u64::try_from(max_bytes).unwrap_or(u64::MAX);
    let declared = response.content_length();
    if declared.is_some_and(|size| size > max_u64) {
        return Err(CappedBodyError::TooLarge);
    }
    // Preallocate a small bounded hint only: a server can lie in either direction,
    // so the header never sizes the allocation and never replaces the stream cap.
    let initial_capacity = declared
        .and_then(|size| usize::try_from(size).ok())
        .map_or(0, |size| size.min(max_bytes).min(64 * 1024));
    let mut body = Vec::with_capacity(initial_capacity);
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| CappedBodyError::Read(format!("{error}")))?;
        if body.len().saturating_add(chunk.len()) > max_bytes {
            return Err(CappedBodyError::TooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

pub fn format_file_size(bytes: f64) -> String {
    if bytes < 1024.0 {
        format!("{bytes:.2} B")
    } else if bytes < 1024.0 * 1024.0 {
        format!("{:.2} KiB", bytes / 1024.0)
    } else if bytes < 1024.0 * 1024.0 * 1024.0 {
        format!("{:.2} MiB", bytes / (1024.0 * 1024.0))
    } else {
        format!("{:.2} GiB", bytes / (1024.0 * 1024.0 * 1024.0))
    }
}

pub fn decode_windows_1251(bytes: &[u8]) -> String {
    let (cow, _, _) = encoding_rs::WINDOWS_1251.decode(bytes);
    cow.to_string()
}

pub fn decode_rutracker_page(bytes: &[u8]) -> String {
    std::str::from_utf8(bytes).map_or_else(|_| decode_windows_1251(bytes), ToString::to_string)
}

#[must_use]
pub fn is_rutracker_challenge(text: &str) -> bool {
    let lower = text.to_lowercase();
    [
        "ddos-guard",
        "cf-chl",
        "just a moment",
        "проверка соединения",
        "доступ ограничен",
        "captcha",
    ]
    .iter()
    .any(|marker| lower.contains(marker))
}

pub fn rutracker_challenge_error() -> String {
    "blocked: anti-bot challenge on rutracker".to_string()
}

pub fn is_cloudflare_challenge(text: &str) -> bool {
    let lower = text.to_lowercase();
    ["cf-chl", "just a moment"]
        .iter()
        .any(|marker| lower.contains(marker))
}

pub fn cloudflare_blocked_error(host: &str) -> String {
    format!("blocked: Cloudflare challenge on {host}")
}

pub fn host_from_url(url: &str) -> &str {
    let without_scheme = url.split_once("://").map_or(url, |(_, rest)| rest);
    without_scheme.split('/').next().unwrap_or(url)
}

pub fn cookies_to_header(cookies: &HashMap<String, String>) -> String {
    cookies
        .iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("; ")
}

pub fn extract_cookies_from_headers(
    headers: &reqwest::header::HeaderMap,
    cookies: &mut HashMap<String, String>,
) {
    for header in headers.get_all("set-cookie") {
        if let Ok(val) = header.to_str() {
            if let Some(eq_pos) = val.find('=') {
                let name = val[..eq_pos].trim().to_string();
                let rest = &val[eq_pos + 1..];
                let value = rest.split(';').next().unwrap_or("").trim().to_string();
                if !name.is_empty() {
                    cookies.insert(name, value);
                }
            }
        }
    }
}

pub fn url_encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            b' ' => "+".to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

pub fn parse_seeders_leechers(s: &str) -> (u32, u32) {
    let re = regex_lite::Regex::new(r"Seeders:\s*(\d+)\s*/\s*Leechers:\s*(\d+)").ok();
    re.and_then(|r| r.captures(s)).map_or((0, 0), |c| {
        (
            c.get(1).and_then(|m| m.as_str().parse().ok()).unwrap_or(0),
            c.get(2).and_then(|m| m.as_str().parse().ok()).unwrap_or(0),
        )
    })
}

pub fn is_valid_torrent(name: &str, url: &str) -> bool {
    if name.trim().is_empty() {
        return false;
    }
    if name.len() < 5 {
        return false;
    }
    if !url.starts_with("/view/") {
        return false;
    }
    if name
        .chars()
        .all(|c| c.is_ascii_digit() || c.is_whitespace() || c == '.' || c == ',')
    {
        return false;
    }
    let lower = name.to_lowercase();
    !(lower.starts_with("comment") || lower == "1 comment" || lower == "no comments")
}

pub fn parse_rus_number(s: &str) -> u32 {
    let cleaned: String = s
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == ',')
        .collect();
    let without_comma = cleaned.replace(',', "");
    without_comma.parse().unwrap_or(0)
}

pub fn absolute_detail_url(origin: &str, href: &str) -> String {
    let href = href.trim();
    if let Some(http_origin) = origin
        .strip_prefix("https://")
        .map(|host| format!("http://{host}"))
    {
        if href == http_origin {
            return origin.to_string();
        }
        if let Some(rest) = href.strip_prefix(&http_origin) {
            if rest.starts_with('/') {
                return format!("{origin}{rest}");
            }
        }
    }
    if href.starts_with("https://") || href.starts_with("http://") {
        href.to_string()
    } else if href.starts_with("//") {
        format!("https:{href}")
    } else if href.contains(':') {
        String::new()
    } else if href.starts_with('/') {
        format!("{origin}{href}")
    } else {
        format!("{origin}/{}", href.trim_start_matches('/'))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn test_format_file_size_bytes() {
        assert_eq!(format_file_size(0.0), "0.00 B");
        assert_eq!(format_file_size(512.0), "512.00 B");
    }

    #[test]
    fn test_format_file_size_kib() {
        assert_eq!(format_file_size(1024.0), "1.00 KiB");
        assert_eq!(format_file_size(2048.0), "2.00 KiB");
    }

    #[test]
    fn test_format_file_size_mib() {
        assert_eq!(format_file_size(1_048_576.0), "1.00 MiB");
        assert_eq!(format_file_size(1_572_864.0), "1.50 MiB");
    }

    #[test]
    fn test_format_file_size_gib() {
        assert_eq!(format_file_size(1_073_741_824.0), "1.00 GiB");
    }

    #[test]
    fn test_is_valid_torrent_short_name() {
        assert!(!is_valid_torrent("ab", "/view/123"));
    }

    #[test]
    fn rutracker_challenge_detection_handles_http_200_pages() {
        assert!(is_rutracker_challenge(
            "<title>Just a moment...</title><script>cf-chl-platform</script>"
        ));
        assert!(is_rutracker_challenge("ПРОВЕРКА СОЕДИНЕНИЯ"));
        assert!(!is_rutracker_challenge(
            "<a href=\"profile.php?mode=viewprofile\">Profile</a>"
        ));
    }
    #[test]
    fn rutracker_challenge_detection_matches_login_page_shape() {
        assert!(is_rutracker_challenge(
            "<html><head><title>Just a moment...</title></head><body>cf-chl challenge-platform</body></html>"
        ));
        assert!(is_rutracker_challenge("DDoS-Guard protection"));
        assert!(is_rutracker_challenge("captcha"));
    }

    #[test]
    fn rutracker_challenge_detection_accepts_plain_forum_pages() {
        assert!(!is_rutracker_challenge(
            "<form action=\"login.php\"><input name=\"login_username\"><input name=\"login_password\"></form>"
        ));
        assert!(!is_rutracker_challenge(
            "<a href=\"profile.php?mode=viewprofile\">Profile</a> logout"
        ));
    }

    #[test]
    fn resolve_proxy_prefers_snake_case_and_drops_blanks() {
        assert_eq!(resolve_proxy(None, None), None);
        assert_eq!(
            resolve_proxy(None, Some("http://127.0.0.1:7890".to_string())),
            Some("http://127.0.0.1:7890".to_string())
        );
        assert_eq!(
            resolve_proxy(
                Some("socks5h://127.0.0.1:10808".to_string()),
                Some("http://127.0.0.1:7890".to_string())
            ),
            Some("socks5h://127.0.0.1:10808".to_string())
        );
        assert_eq!(
            resolve_proxy(Some("   ".to_string()), Some(String::new())),
            None
        );
        assert_eq!(
            resolve_proxy(Some("  http://127.0.0.1:7890  ".to_string()), None),
            Some("http://127.0.0.1:7890".to_string())
        );
    }

    #[test]
    fn resolve_proxy_moves_socks_dns_resolution_to_the_proxy() {
        assert_eq!(
            resolve_proxy(Some("socks5://127.0.0.1:10808".to_string()), None),
            Some("socks5h://127.0.0.1:10808".to_string())
        );
        assert_eq!(
            resolve_proxy(Some("socks4://127.0.0.1:1080".to_string()), None),
            Some("socks4a://127.0.0.1:1080".to_string())
        );
    }

    #[test]
    fn proxy_with_remote_dns_leaves_remote_and_non_socks_schemes_alone() {
        assert_eq!(
            proxy_with_remote_dns("socks5h://user:pass@10.0.0.1:1080".to_string()),
            "socks5h://user:pass@10.0.0.1:1080"
        );
        assert_eq!(
            proxy_with_remote_dns("http://127.0.0.1:7890".to_string()),
            "http://127.0.0.1:7890"
        );
        assert_eq!(
            proxy_with_remote_dns("127.0.0.1:1080".to_string()),
            "127.0.0.1:1080"
        );
    }

    #[test]
    fn proxy_with_remote_dns_keeps_credentials_and_ignores_scheme_case() {
        assert_eq!(
            proxy_with_remote_dns("SOCKS5://user:pass@127.0.0.1:10808".to_string()),
            "socks5h://user:pass@127.0.0.1:10808"
        );
    }

    #[test]
    fn test_is_valid_torrent_comment() {
        assert!(!is_valid_torrent("Comment", "/view/123"));
        assert!(!is_valid_torrent("1 comment", "/view/123"));
        assert!(!is_valid_torrent("no comments", "/view/123"));
    }

    #[test]
    fn test_is_valid_torrent_no_url() {
        assert!(!is_valid_torrent("Valid Title", ""));
    }

    #[test]
    fn test_is_valid_torrent_valid() {
        assert!(is_valid_torrent(
            "[Erai-raws] Anime Title [1080p][HEVC]",
            "/view/12345"
        ));
    }

    #[test]
    fn cloudflare_challenge_detection_matches_interstitial_pages() {
        assert!(is_cloudflare_challenge(
            "<title>Just a moment...</title><script>cf-chl-platform</script>"
        ));
        assert!(is_cloudflare_challenge("cf-chl challenge-platform"));
    }

    #[test]
    fn cloudflare_challenge_detection_accepts_plain_tracker_pages() {
        assert!(!is_cloudflare_challenge(""));
        assert!(!is_cloudflare_challenge(
            "<div class=\"home_list_entry\"><div class=\"link\"><a>[Erai-raws] Title</a></div></div>"
        ));
        assert!(!is_cloudflare_challenge(
            "<a href=\"profile.php?mode=viewprofile\">Profile</a>"
        ));
    }

    #[test]
    fn cloudflare_blocked_error_names_the_host() {
        assert_eq!(
            cloudflare_blocked_error("animetosho.org"),
            "blocked: Cloudflare challenge on animetosho.org"
        );
    }

    #[test]
    fn host_from_url_strips_scheme_and_path() {
        assert_eq!(host_from_url("https://nyaa.si/"), "nyaa.si");
        assert_eq!(host_from_url("https://sukebei.nyaa.si/"), "sukebei.nyaa.si");
        assert_eq!(
            host_from_url("http://animetosho.org/view/3"),
            "animetosho.org"
        );
        assert_eq!(
            host_from_url("https://rutracker.org/forum/index.php"),
            "rutracker.org"
        );
        assert_eq!(
            host_from_url("rutracker.org/forum/index.php"),
            "rutracker.org"
        );
    }

    #[tokio::test]
    async fn read_body_capped_enforces_max_bytes() {
        fn response_with(body: reqwest::Body) -> reqwest::Response {
            let inner = http::Response::builder()
                .status(200)
                .body(body)
                .expect("response");
            reqwest::Response::from(inner)
        }
        // Accumulation across chunks: 8 + 8 + 8 exceeds a 16-byte cap
        // on the third chunk, not on the first read.
        let chunks = futures::stream::iter(vec![
            Ok::<Vec<u8>, std::convert::Infallible>(vec![b'x'; 8]),
            Ok(vec![b'x'; 8]),
            Ok(vec![b'x'; 8]),
        ]);
        let over = response_with(reqwest::Body::wrap_stream(chunks));
        assert!(matches!(
            read_body_capped(over, 16).await,
            Err(CappedBodyError::TooLarge)
        ));
        // Exact boundary passes: the check rejects only past the cap.
        let exact = response_with(reqwest::Body::from(vec![b'x'; 16]));
        let bytes = read_body_capped(exact, 16)
            .await
            .expect("boundary reads fully");
        assert_eq!(bytes.len(), 16);
        // Under the cap reads fully.
        let under = response_with(reqwest::Body::from(vec![b'x'; 1024]));
        let bytes = read_body_capped(under, 2048)
            .await
            .expect("under cap reads fully");
        assert_eq!(bytes.len(), 1024);
    }

    async fn loopback_response(
        response: &[u8],
        hold_open: bool,
    ) -> (String, tokio::task::JoinHandle<()>) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind loopback");
        let addr = listener.local_addr().expect("loopback addr");
        let response = response.to_vec();
        let handle = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.expect("accept loopback");
            let mut request = Vec::new();
            let mut buffer = [0u8; 512];
            while !request.windows(4).any(|window| window == b"\r\n\r\n") {
                let read = stream.read(&mut buffer).await.expect("read request");
                if read == 0 {
                    break;
                }
                request.extend_from_slice(&buffer[..read]);
            }
            stream.write_all(&response).await.expect("write response");
            stream.flush().await.expect("flush response");
            if hold_open {
                tokio::time::sleep(Duration::from_secs(5)).await;
            }
        });
        (format!("http://{addr}/"), handle)
    }

    fn loopback_client() -> reqwest::Client {
        reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(5))
            .build()
            .expect("loopback client")
    }

    #[tokio::test]
    async fn read_body_capped_streams_chunked_without_content_length() {
        let response = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n4\r\nabcd\r\n4\r\nefgh\r\n0\r\n\r\n";
        let (url, server) = loopback_response(response, false).await;
        let resp = loopback_client()
            .get(&url)
            .send()
            .await
            .expect("chunked response");
        assert!(resp
            .headers()
            .get(reqwest::header::CONTENT_LENGTH)
            .is_none());
        let bytes = read_body_capped(resp, 8).await.expect("within cap");
        assert_eq!(bytes, b"abcdefgh");
        server.await.expect("server");

        let over = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n4\r\nabcd\r\n4\r\nefgh\r\n0\r\n\r\n";
        let (url, server) = loopback_response(over, false).await;
        let resp = loopback_client()
            .get(&url)
            .send()
            .await
            .expect("chunked over response");
        assert!(matches!(
            read_body_capped(resp, 7).await,
            Err(CappedBodyError::TooLarge)
        ));
        server.await.expect("server");
    }

    #[tokio::test]
    async fn read_body_capped_limits_close_delimited_body_without_content_length() {
        let response =
            b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n0123456789abcdef0123456789abcdef";
        let (url, server) = loopback_response(response, false).await;
        let resp = loopback_client()
            .get(&url)
            .send()
            .await
            .expect("close-delimited response");
        assert!(resp
            .headers()
            .get(reqwest::header::CONTENT_LENGTH)
            .is_none());
        assert!(matches!(
            read_body_capped(resp, 16).await,
            Err(CappedBodyError::TooLarge)
        ));
        server.await.expect("server");
    }

    #[tokio::test]
    async fn read_body_capped_rejects_overstated_content_length_without_body() {
        let response =
            b"HTTP/1.1 200 OK\r\nContent-Length: 1048576\r\nConnection: keep-alive\r\n\r\n";
        let (url, server) = loopback_response(response, true).await;
        let resp = loopback_client()
            .get(&url)
            .send()
            .await
            .expect("headers response");
        assert_eq!(resp.content_length(), Some(1_048_576));
        let result =
            tokio::time::timeout(Duration::from_millis(500), read_body_capped(resp, 16)).await;
        assert!(matches!(result, Ok(Err(CappedBodyError::TooLarge))));
        server.abort();
    }

    #[tokio::test]
    async fn read_body_capped_does_not_trust_understated_content_length() {
        let response =
            b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\nConnection: close\r\n\r\n0123456789abcdef";
        let (url, server) = loopback_response(response, false).await;
        let resp = loopback_client()
            .get(&url)
            .send()
            .await
            .expect("understated response");
        let result = read_body_capped(resp, 16).await;
        server.abort();
        match result {
            Ok(bytes) => assert_eq!(bytes.len(), 8),
            Err(CappedBodyError::Read(_)) => {}
            Err(CappedBodyError::TooLarge) => {
                panic!("declared 8 bytes fit under the 16-byte cap")
            }
        }
    }

    #[tokio::test]
    async fn read_body_capped_fails_closed_on_invalid_content_length() {
        let response =
            b"HTTP/1.1 200 OK\r\nContent-Length: not-a-number\r\nConnection: close\r\n\r\nignored";
        let (url, server) = loopback_response(response, false).await;
        let result = match loopback_client().get(&url).send().await {
            Ok(resp) => Some(read_body_capped(resp, 64).await),
            Err(_) => None,
        };
        server.abort();
        if let Some(result) = result {
            assert!(matches!(result, Err(CappedBodyError::Read(_))));
        }
    }
}
