//! Staged reachability diagnosis for the HTTP paths the app depends on.
//!
//! A single "request failed" string cannot tell DNS from TCP, TLS, an HTTP
//! status, or an anti-bot interstitial. This module records every stage with
//! its own latency so the first failing one is explicit. It talks to the
//! target exactly like the scrapers do: same user agent, same IPv4-first
//! resolver, same optional proxy, HTTP/1.1 for `RuTracker`.

use std::collections::BTreeSet;
use std::net::SocketAddr;
use std::time::{Duration, Instant};

use reqwest::Method;
use serde::Serialize;
use tokio::net::TcpStream;
use tokio::time::timeout;
use url::Url;

use crate::scrapers::clients::{
    build_client_inner, is_cloudflare_challenge, is_rutracker_challenge, read_body_capped,
    resolve_proxy, RUTRACKER_DEFAULT_UA,
};
use crate::scrapers::resilience::sanitize_error_message;
use crate::torrent::helpers::redact_proxy_url;

const DNS_TIMEOUT: Duration = Duration::from_secs(5);
const TCP_TIMEOUT: Duration = Duration::from_secs(5);
const HTTPS_TIMEOUT_SECS: u64 = 15;
const MAX_ADDRESSES_PER_FAMILY: usize = 3;
const MAX_BODY_BYTES: usize = 512 * 1024;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DiagVerdict {
    Ok,
    DnsFailed,
    TcpFailed,
    TlsFailed,
    HttpStatus,
    AntiBot,
    ProxyFailed,
    RequestFailed,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProxyRouteProbe {
    pub host: String,
    pub port: u16,
    pub ok: bool,
    pub latency_ms: u64,
    pub error: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DnsAnswer {
    pub address: String,
    pub family: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TcpProbe {
    pub address: String,
    pub family: String,
    pub ok: bool,
    pub latency_ms: u64,
    pub error: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HttpsProbe {
    pub ok: bool,
    pub status: Option<u16>,
    pub http_version: Option<String>,
    pub remote_address: Option<String>,
    pub latency_ms: u64,
    pub challenge: bool,
    pub error_stage: Option<String>,
    pub error: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NetworkDiagnosis {
    pub host: String,
    pub port: u16,
    pub proxy: Option<String>,
    pub proxy_route: Option<ProxyRouteProbe>,
    pub dns: Vec<DnsAnswer>,
    pub dns_error: Option<String>,
    pub tcp: Vec<TcpProbe>,
    pub ipv6_reachable: Option<bool>,
    pub https: HttpsProbe,
    pub verdict: DiagVerdict,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum DiagMethod {
    Get,
    Head,
    Post,
}

impl DiagMethod {
    fn parse(raw: Option<&str>) -> Result<Self, String> {
        match raw
            .map(|value| value.trim().to_ascii_uppercase())
            .as_deref()
        {
            None | Some("") | Some("GET") => Ok(Self::Get),
            Some("HEAD") => Ok(Self::Head),
            Some("POST") => Ok(Self::Post),
            Some(other) => Err(format!("unsupported method: {other}")),
        }
    }

    fn reqwest(self) -> Method {
        match self {
            Self::Get => Method::GET,
            Self::Head => Method::HEAD,
            Self::Post => Method::POST,
        }
    }

    const fn reads_body(self) -> bool {
        !matches!(self, Self::Head)
    }
}

struct DiagRequest<'a> {
    method: DiagMethod,
    body: Option<&'a str>,
    expected_status: &'a [u16],
}

pub fn classify_request_error(error: &str) -> &'static str {
    let lower = error.to_ascii_lowercase();
    if lower.contains("certificate")
        || lower.contains("tls")
        || lower.contains("ssl")
        || lower.contains("handshake")
    {
        "tls"
    } else if lower.contains("dns")
        || lower.contains("resolve")
        || lower.contains("name or service")
    {
        "dns"
    } else if lower.contains("connect")
        || lower.contains("timed out")
        || lower.contains("timeout")
        || lower.contains("unreachable")
        || lower.contains("refused")
    {
        "tcp"
    } else {
        "request"
    }
}

pub fn classify_http_error(error: &reqwest::Error) -> &'static str {
    use std::error::Error;

    let mut chain = String::new();
    let mut source = error.source();
    while let Some(cause) = source {
        use std::fmt::Write;
        let _ = write!(chain, " {cause}");
        source = cause.source();
    }
    let stage = classify_request_error(&chain);
    if stage == "request" && (error.is_timeout() || error.is_connect()) {
        "tcp"
    } else {
        stage
    }
}

fn target(url: &str) -> Result<(Url, String, u16), String> {
    let parsed = Url::parse(url).map_err(|error| format!("invalid url: {error}"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("only http and https are supported".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("credentials in the url are not supported".to_string());
    }
    let host = parsed
        .host_str()
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "url has no host".to_string())?
        .to_string();
    let port = parsed
        .port_or_known_default()
        .ok_or_else(|| "url has no port".to_string())?;
    Ok((parsed, host, port))
}

const fn family_of(addr: &SocketAddr) -> &'static str {
    if addr.is_ipv4() {
        "ipv4"
    } else {
        "ipv6"
    }
}

async fn resolve(host: &str, port: u16) -> (Vec<SocketAddr>, Option<String>) {
    match timeout(DNS_TIMEOUT, tokio::net::lookup_host((host, port))).await {
        Ok(Ok(addrs)) => {
            let mut unique = BTreeSet::new();
            let mut v4 = Vec::new();
            let mut v6 = Vec::new();
            for addr in addrs {
                if !unique.insert(addr) {
                    continue;
                }
                if addr.is_ipv4() {
                    if v4.len() < MAX_ADDRESSES_PER_FAMILY {
                        v4.push(addr);
                    }
                } else if v6.len() < MAX_ADDRESSES_PER_FAMILY {
                    v6.push(addr);
                }
            }
            v4.extend(v6);
            (v4, None)
        }
        Ok(Err(error)) => (Vec::new(), Some(error.to_string())),
        Err(_) => (Vec::new(), Some("dns timeout".to_string())),
    }
}

async fn probe_tcp(addresses: &[SocketAddr]) -> Vec<TcpProbe> {
    let mut pending = tokio::task::JoinSet::new();
    for (index, addr) in addresses.iter().copied().enumerate() {
        pending.spawn(async move {
            let started = Instant::now();
            let result = timeout(TCP_TIMEOUT, TcpStream::connect(addr)).await;
            (
                index,
                TcpProbe {
                    address: addr.ip().to_string(),
                    family: family_of(&addr).to_string(),
                    ok: matches!(result, Ok(Ok(_))),
                    latency_ms: started.elapsed().as_millis() as u64,
                    error: match result {
                        Ok(Ok(_)) => None,
                        Ok(Err(error)) => Some(error.to_string()),
                        Err(_) => Some("tcp timeout".to_string()),
                    },
                },
            )
        });
    }
    let mut ordered: Vec<Option<TcpProbe>> = vec![None; addresses.len()];
    while let Some(joined) = pending.join_next().await {
        if let Ok((index, probe)) = joined {
            ordered[index] = Some(probe);
        }
    }
    ordered.into_iter().flatten().collect()
}

fn challenge_for(host: &str, body: &str) -> bool {
    if host == "rutracker.org" || host.ends_with(".rutracker.org") {
        is_rutracker_challenge(body)
    } else {
        is_cloudflare_challenge(body)
    }
}

fn status_ok(status: u16, expected: &[u16]) -> bool {
    if expected.is_empty() {
        (200..400).contains(&status)
    } else {
        expected.contains(&status)
    }
}

async fn probe_https(
    parsed: &Url,
    host: &str,
    proxy: Option<&str>,
    request: &DiagRequest<'_>,
) -> HttpsProbe {
    let http1_only = host == "rutracker.org" || host.ends_with(".rutracker.org");
    let client = match build_client_inner(
        HTTPS_TIMEOUT_SECS,
        false,
        http1_only,
        RUTRACKER_DEFAULT_UA,
        proxy,
    ) {
        Ok(client) => client,
        Err(error) => {
            return HttpsProbe {
                ok: false,
                status: None,
                http_version: None,
                remote_address: None,
                latency_ms: 0,
                challenge: false,
                error_stage: Some("client".to_string()),
                error: Some(error),
            };
        }
    };

    let mut builder = client.request(request.method.reqwest(), parsed.clone());
    if let Some(body) = request.body {
        builder = builder
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(body.to_string());
    }

    let started = Instant::now();
    match builder.send().await {
        Ok(response) => {
            let status = response.status().as_u16();
            let http_version = format!("{:?}", response.version());
            let remote_address = response.remote_addr().map(|addr| addr.to_string());
            let body = if request.method.reads_body() {
                read_body_capped(response, MAX_BODY_BYTES)
                    .await
                    .unwrap_or_default()
            } else {
                Vec::new()
            };
            let text = String::from_utf8_lossy(&body);
            HttpsProbe {
                ok: status_ok(status, request.expected_status),
                status: Some(status),
                http_version: Some(http_version),
                remote_address,
                latency_ms: started.elapsed().as_millis() as u64,
                challenge: challenge_for(host, &text),
                error_stage: None,
                error: None,
            }
        }
        Err(error) => {
            let message = sanitize_error_message(&error.to_string());
            HttpsProbe {
                ok: false,
                status: None,
                http_version: None,
                remote_address: None,
                latency_ms: started.elapsed().as_millis() as u64,
                challenge: false,
                error_stage: Some(classify_http_error(&error).to_string()),
                error: Some(message),
            }
        }
    }
}

fn proxy_endpoint(proxy_url: &str) -> Result<(String, u16), String> {
    let parsed = Url::parse(proxy_url).map_err(|_| "invalid proxy url".to_string())?;
    let scheme = parsed.scheme().to_ascii_lowercase();
    let default_port = match scheme.as_str() {
        "http" => 80,
        "https" => 443,
        "socks5" | "socks5h" | "socks4" | "socks4a" => 1080,
        _ => return Err("unsupported proxy scheme".to_string()),
    };
    let host = parsed
        .host_str()
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "proxy url has no host".to_string())?
        .to_string();
    Ok((host, parsed.port().unwrap_or(default_port)))
}

fn verdict(
    https: &HttpsProbe,
    dns_empty: bool,
    proxy_configured: bool,
    proxy_ok: Option<bool>,
) -> DiagVerdict {
    if proxy_ok == Some(false) {
        return DiagVerdict::ProxyFailed;
    }
    if https.challenge {
        return DiagVerdict::AntiBot;
    }
    if https.error.is_some() {
        return match https.error_stage.as_deref() {
            Some("proxy" | "client") if proxy_configured => DiagVerdict::ProxyFailed,
            Some("tls") => DiagVerdict::TlsFailed,
            Some("dns") => DiagVerdict::DnsFailed,
            Some("tcp") if !proxy_configured => DiagVerdict::TcpFailed,
            _ => DiagVerdict::RequestFailed,
        };
    }
    if https.ok {
        return DiagVerdict::Ok;
    }
    if https.status.is_some() {
        return DiagVerdict::HttpStatus;
    }
    if dns_empty {
        return DiagVerdict::DnsFailed;
    }
    DiagVerdict::RequestFailed
}

pub async fn diagnose_with(
    url: &str,
    proxy: Option<&str>,
    method: Option<&str>,
    body: Option<&str>,
    expected_status: &[u16],
) -> Result<NetworkDiagnosis, String> {
    let method = DiagMethod::parse(method)?;
    if body.is_some() && method != DiagMethod::Post {
        return Err("request body is only supported for POST".to_string());
    }
    let request = DiagRequest {
        method,
        body,
        expected_status,
    };
    let (parsed, host, port) = target(url)?;
    let route_target = match proxy {
        Some(proxy_url) => match proxy_endpoint(proxy_url) {
            Ok((proxy_host, proxy_port)) => Ok((proxy_host, proxy_port)),
            Err(error) => Err(ProxyRouteProbe {
                host: String::new(),
                port: 0,
                ok: false,
                latency_ms: 0,
                error: Some(sanitize_error_message(&error)),
            }),
        },
        None => Ok((host.clone(), port)),
    };
    let (
        proxy_route,
        dns,
        dns_error,
        tcp,
        ipv6_reachable,
    ): (
        Option<ProxyRouteProbe>,
        Vec<DnsAnswer>,
        Option<String>,
        Vec<TcpProbe>,
        Option<bool>,
    ) = match route_target {
        Ok((route_host, route_port)) => {
            let (addresses, dns_error) = resolve(&route_host, route_port).await;
            let dns: Vec<DnsAnswer> = addresses
                .iter()
                .map(|addr| DnsAnswer {
                    address: addr.ip().to_string(),
                    family: family_of(addr).to_string(),
                })
                .collect();
            let tcp = probe_tcp(&addresses).await;
            let ipv6_reachable = {
                let mut seen = false;
                let mut ok = false;
                for probe in &tcp {
                    if probe.family == "ipv6" {
                        seen = true;
                        ok |= probe.ok;
                    }
                }
                seen.then_some(ok)
            };
            let proxy_route = proxy.map(|_| {
                let reachable = tcp.iter().any(|probe| probe.ok);
                let latency_ms = tcp
                    .iter()
                    .filter(|probe| probe.ok)
                    .map(|probe| probe.latency_ms)
                    .min()
                    .unwrap_or(0);
                let error = if reachable {
                    None
                } else {
                    Some(
                        tcp.iter()
                            .find_map(|probe| probe.error.clone())
                            .or_else(|| dns_error.clone())
                            .unwrap_or_else(|| "proxy endpoint unreachable".to_string()),
                    )
                };
                ProxyRouteProbe {
                    host: route_host.clone(),
                    port: route_port,
                    ok: reachable,
                    latency_ms,
                    error,
                }
            });
            (proxy_route, dns, dns_error, tcp, ipv6_reachable)
        }
        Err(route) => (Some(route), Vec::new(), None, Vec::new(), None),
    };
    let https = if proxy_route.as_ref().is_some_and(|route| !route.ok) {
        HttpsProbe {
            ok: false,
            status: None,
            http_version: None,
            remote_address: None,
            latency_ms: 0,
            challenge: false,
            error_stage: Some("proxy".to_string()),
            error: proxy_route.as_ref().and_then(|route| route.error.clone()),
        }
    } else {
        probe_https(&parsed, &host, proxy, &request).await
    };
    let verdict = verdict(
        &https,
        dns.is_empty(),
        proxy.is_some(),
        proxy_route.as_ref().map(|route| route.ok),
    );
    Ok(NetworkDiagnosis {
        host,
        port,
        proxy: proxy.map(redact_proxy_url),
        proxy_route,
        dns,
        dns_error,
        tcp,
        ipv6_reachable,
        https,
        verdict,
    })
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn network_diagnose(
    url: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
    method: Option<String>,
    body: Option<String>,
    expectedStatus: Option<Vec<u16>>,
) -> Result<NetworkDiagnosis, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let expected = expectedStatus.unwrap_or_default();
    diagnose_with(
        &url,
        proxy.as_deref(),
        method.as_deref(),
        body.as_deref(),
        &expected,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_https_targets_and_defaults_the_port() {
        let (_, host, port) = target("https://rutracker.org/forum/index.php").expect("target");
        assert_eq!(host, "rutracker.org");
        assert_eq!(port, 443);
        let (_, host, port) = target("http://127.0.0.1:8080/check").expect("target");
        assert_eq!(host, "127.0.0.1");
        assert_eq!(port, 8080);
    }

    #[test]
    fn rejects_non_http_schemes_and_embedded_credentials() {
        assert!(target("ftp://rutracker.org/file").is_err());
        assert!(target("https://user:secret@rutracker.org/").is_err());
        assert!(target("not a url").is_err());
    }

    #[test]
    fn parses_diagnostic_methods() {
        assert_eq!(DiagMethod::parse(None).unwrap(), DiagMethod::Get);
        assert_eq!(DiagMethod::parse(Some("get")).unwrap(), DiagMethod::Get);
        assert_eq!(DiagMethod::parse(Some("HEAD")).unwrap(), DiagMethod::Head);
        assert_eq!(DiagMethod::parse(Some(" post ")).unwrap(), DiagMethod::Post);
        assert!(DiagMethod::parse(Some("PUT")).is_err());
    }

    #[test]
    fn expected_statuses_override_the_default_success_range() {
        assert!(status_ok(204, &[]));
        assert!(!status_ok(404, &[]));
        assert!(status_ok(401, &[200, 401]));
        assert!(!status_ok(401, &[200]));
        assert!(!status_ok(500, &[401]));
    }

    #[test]
    fn classifies_request_errors_by_stage() {
        assert_eq!(
            classify_request_error("error sending request: connection refused (os error 10061)"),
            "tcp"
        );
        assert_eq!(
            classify_request_error("invalid peer certificate: UnknownIssuer"),
            "tls"
        );
        assert_eq!(
            classify_request_error("dns error: failed to lookup address information"),
            "dns"
        );
        assert_eq!(classify_request_error("operation timed out"), "tcp");
        assert_eq!(
            classify_request_error("error decoding response body"),
            "request"
        );
    }

    #[test]
    fn anti_bot_and_status_verdicts_are_distinct() {
        let blocked = HttpsProbe {
            ok: true,
            status: Some(200),
            http_version: None,
            remote_address: None,
            latency_ms: 1,
            challenge: true,
            error_stage: None,
            error: None,
        };
        assert_eq!(verdict(&blocked, false, false, None), DiagVerdict::AntiBot);

        let not_found = HttpsProbe {
            challenge: false,
            ok: false,
            status: Some(404),
            ..blocked
        };
        assert_eq!(verdict(&not_found, false, false, None), DiagVerdict::HttpStatus);
    }

    #[test]
    fn proxy_route_failures_are_fail_closed() {
        let blocked = HttpsProbe {
            ok: false,
            status: None,
            http_version: None,
            remote_address: None,
            latency_ms: 0,
            challenge: false,
            error_stage: Some("proxy".to_string()),
            error: Some("proxy endpoint unreachable".to_string()),
        };
        assert_eq!(
            verdict(&blocked, true, true, Some(false)),
            DiagVerdict::ProxyFailed
        );
        let tunnel_failure = HttpsProbe {
            error_stage: Some("client".to_string()),
            ..blocked.clone()
        };
        assert_eq!(
            verdict(&tunnel_failure, false, true, Some(true)),
            DiagVerdict::ProxyFailed
        );
        let service_failure = HttpsProbe {
            error_stage: Some("tcp".to_string()),
            ..blocked
        };
        assert_eq!(
            verdict(&service_failure, false, true, Some(true)),
            DiagVerdict::RequestFailed
        );
    }

    #[test]
    fn parses_proxy_endpoints_without_credentials() {
        let (host, port) =
            proxy_endpoint("http://user:secret@127.0.0.1:7890/path").expect("proxy endpoint");
        assert_eq!(host, "127.0.0.1");
        assert_eq!(port, 7890);
        let (host, port) = proxy_endpoint("socks5h://[::1]").expect("proxy endpoint");
        assert_eq!(host, "[::1]");
        assert_eq!(port, 1080);
        assert!(proxy_endpoint("ftp://127.0.0.1:21").is_err());
        assert!(proxy_endpoint("not a url").is_err());
    }

    #[tokio::test]
    #[ignore = "live network: prints a real staged report"]
    async fn live_rutracker_diagnosis() {
        let report = diagnose_with(
            "https://rutracker.org/forum/index.php",
            None,
            None,
            None,
            &[],
        )
        .await
        .expect("diagnosis");
        println!(
            "{}",
            serde_json::to_string_pretty(&report).expect("serialize report")
        );
    }
}
