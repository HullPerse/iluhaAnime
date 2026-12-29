#![allow(clippy::too_many_arguments)]

use scraper::{Html, Selector};
use serde::Deserialize;
use std::sync::LazyLock;
use std::time::Instant;

fn hardcoded_selector(raw: &str) -> Selector {
    Selector::parse(raw).expect("hardcoded scraper selector must parse")
}

static ERAI_ENTRY_SEL: LazyLock<Selector> =
    LazyLock::new(|| hardcoded_selector(".home_list_entry"));
static ERAI_LINK_SEL: LazyLock<Selector> = LazyLock::new(|| hardcoded_selector(".link > a"));
static ERAI_SIZE_SEL: LazyLock<Selector> = LazyLock::new(|| hardcoded_selector(".size"));
static ANCHOR_SEL: LazyLock<Selector> = LazyLock::new(|| hardcoded_selector("a"));
static SPAN_TITLE_SEL: LazyLock<Selector> = LazyLock::new(|| hardcoded_selector("span[title]"));
static NYAA_ROW_SEL: LazyLock<Selector> =
    LazyLock::new(|| hardcoded_selector("table.torrent-list tbody tr"));
static CELL_SEL: LazyLock<Selector> = LazyLock::new(|| hardcoded_selector("td"));
static RUTRACKER_ROW_SEL: LazyLock<Selector> =
    LazyLock::new(|| hardcoded_selector("tr.hl-tr, tr.hl-tr1, tr.hl-tr2, tr[id^='trs-tr-']"));
static RUTRACKER_TOPIC_SEL: LazyLock<Selector> =
    LazyLock::new(|| hardcoded_selector("a[data-topic_id], a.tLink, a.med.tLink"));
static RUTRACKER_SEED_SEL: LazyLock<Selector> =
    LazyLock::new(|| hardcoded_selector(".seedmed, .seed, [class*='seed']"));
static RUTRACKER_LEECH_SEL: LazyLock<Selector> =
    LazyLock::new(|| hardcoded_selector(".leechmed, .leech, [class*='leech']"));

use crate::auth::{
    load_nekobt_api_key, load_rutracker_cookies, load_rutracker_user_agent, rutracker_browser_fetch,
};

use super::clients::{
    absolute_detail_url, acquire_scraper_slot, build_client_inner, build_rutracker_client,
    cloudflare_blocked_error, cookies_to_header, decode_rutracker_page, format_file_size,
    host_from_url, is_cloudflare_challenge, is_rutracker_challenge, is_valid_torrent,
    parse_rus_number, parse_seeders_leechers, read_body_capped, resolve_proxy,
    rutracker_challenge_error, url_encode, CappedBodyError, NyaaItem, MAX_SEARCH_RESPONSE_BYTES,
    RUTRACKER_DEFAULT_UA,
};
use super::resilience::{
    classify_html_page, reset_source, retry_scraper, run_source, PageShape, ScraperError,
};

#[derive(Deserialize)]
struct NyaaJsonItem {
    name: String,
    #[serde(default)]
    magnet: String,
    #[serde(default)]
    torrent: String,
    size: serde_json::Value,
    #[serde(default)]
    seeders: u32,
    #[serde(default)]
    leechers: u32,
    #[serde(default)]
    url: String,
}

#[derive(Deserialize)]
struct NekoBtSearchData {
    results: Vec<NekoBtTorrentItem>,
}

#[derive(Deserialize)]
struct NekoBtSearchResponse {
    error: bool,
    data: NekoBtSearchData,
    message: Option<String>,
}

#[derive(Deserialize)]
struct NekoBtTorrentItem {
    id: String,
    title: String,
    magnet: String,
    #[serde(default)]
    filesize: String,
    #[serde(default)]
    seeders: String,
    #[serde(default)]
    leechers: String,
}

fn nyaa_json_to_item(item: NyaaJsonItem) -> Option<NyaaItem> {
    if !is_valid_torrent(&item.name, &item.url) {
        return None;
    }

    let size_str = match &item.size {
        serde_json::Value::Number(n) => n.as_f64().map_or_else(String::new, format_file_size),
        serde_json::Value::String(s) => s.clone(),
        _ => String::new(),
    };

    Some(NyaaItem {
        title: item.name,
        magnet: item.magnet,
        torrent: if item.torrent.starts_with("http") {
            item.torrent
        } else {
            format!("https://nyaa.si{}", item.torrent)
        },
        size: size_str,
        seeders: item.seeders,
        leechers: item.leechers,
        category: String::new(),
        link: format!("https://nyaa.si{}", item.url),
        website: String::new(),
        date: String::new(),
    })
}

fn first_non_whitespace_byte(bytes: &[u8]) -> Option<u8> {
    bytes.iter().copied().find(|byte| !byte.is_ascii_whitespace())
}

fn html_page_error(source: &str, html: &str) -> Result<(), ScraperError> {
    match classify_html_page(html) {
        PageShape::Valid => Ok(()),
        PageShape::Login => Err(ScraperError::permanent(format!(
            "{source} returned a login page"
        ))),
        PageShape::Malformed => Err(ScraperError::permanent(format!(
            "{source} returned a malformed page"
        ))),
    }
}

async fn search_nyaa_impl(
    source: &'static str,
    base_url: &str,
    category: &str,
    query: String,
    page: Option<u32>,
    sort: Option<String>,
    order: Option<String>,
    json_converter: fn(NyaaJsonItem) -> Option<NyaaItem>,
    html_parser: fn(&str) -> Vec<NyaaItem>,
    proxy: Option<&str>,
) -> Result<Vec<NyaaItem>, String> {
    let mut params = vec![("q", query.as_str()), ("c", category), ("format", "json")];
    let page_str = page.map(|p| p.to_string());
    let sort_str = sort.as_deref();
    let order_str = order.as_deref();
    let mut extra = Vec::new();
    if let Some(ref p) = page_str {
        extra.push(("p", p.as_str()));
    }
    if let Some(s) = sort_str {
        extra.push(("s", s));
    }
    if let Some(o) = order_str {
        extra.push(("o", o));
    }
    params.extend(extra.iter().copied());
    let display_name = if base_url.contains("sukebei") {
        "Sukebei"
    } else {
        "Nyaa.si"
    };

    run_source(source, || async {
        let client = build_client_inner(
            90,
            false,
            false,
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
            proxy,
        )
        .map_err(ScraperError::permanent)?;
        retry_scraper(3, || async {
            let _slot = acquire_scraper_slot()
                .await
                .map_err(ScraperError::network)?;
            let resp = client
                .get(base_url)
                .query(&params)
                .send()
                .await
                .map_err(|e| ScraperError::network(format!("{display_name} request failed: {e}")))?;
            let status = resp.status();
            if status == 503 || status == 504 {
                return Err(ScraperError::transient(
                    format!(
                        "{display_name} временно недоступен (HTTP {}), попробуйте позже",
                        status.as_u16()
                    ),
                    true,
                ));
            }
            if !status.is_success() {
                let code = status.as_u16();
                return Err(if code == 429 || status.is_server_error() {
                    ScraperError::transient(format!("Nyaa вернул HTTP {code}"), code != 429)
                } else {
                    ScraperError::permanent(format!("Nyaa вернул HTTP {code}"))
                });
            }

            let bytes = match read_body_capped(resp, MAX_SEARCH_RESPONSE_BYTES).await {
                Ok(bytes) => bytes,
                Err(CappedBodyError::TooLarge) => {
                    return Err(ScraperError::permanent(
                        "Search page is too large to display safely",
                    ));
                }
                Err(CappedBodyError::Read(error)) => {
                    return Err(ScraperError::network(format!("Read error: {error}")));
                }
            };

            let first = first_non_whitespace_byte(&bytes)
                .ok_or_else(|| ScraperError::permanent("Nyaa returned an empty response"))?;
            if first == b'[' {
                let items: Vec<NyaaJsonItem> = serde_json::from_slice(&bytes).map_err(|_| {
                    ScraperError::permanent("Nyaa returned an invalid search response")
                })?;
                let result: Vec<NyaaItem> =
                    items.into_iter().filter_map(json_converter).collect();
                return Ok(result);
            }
            if first != b'<' {
                return Err(ScraperError::permanent(
                    "Nyaa returned an unexpected response",
                ));
            }

            let html = String::from_utf8_lossy(&bytes);
            if is_cloudflare_challenge(&html) {
                return Err(ScraperError::blocked(cloudflare_blocked_error(
                    host_from_url(base_url),
                )));
            }
            html_page_error("Nyaa", &html)?;
            Ok(html_parser(&html))
        })
        .await
    })
    .await
}

fn parse_entries(html: &str) -> Vec<NyaaItem> {
    let doc = Html::parse_document(html);
    let entry_sel = &*ERAI_ENTRY_SEL;
    let link_sel = &*ERAI_LINK_SEL;
    let size_sel = &*ERAI_SIZE_SEL;
    let a_sel = &*ANCHOR_SEL;
    let span_sel = &*SPAN_TITLE_SEL;

    let mut items = Vec::with_capacity(64);

    for entry in doc.select(entry_sel) {
        let title = entry
            .select(link_sel)
            .next()
            .map(|a| a.text().collect::<String>().trim().to_string())
            .unwrap_or_default();

        if !title.to_lowercase().contains("erai-raws") {
            continue;
        }

        let size = entry
            .select(size_sel)
            .next()
            .map(|s| s.text().collect::<String>().trim().to_string())
            .unwrap_or_default();

        let mut magnet = String::new();
        let mut torrent = String::new();
        let mut link = String::new();
        let mut website = String::new();

        for a in entry.select(a_sel) {
            if let Some(h) = a.value().attr("href") {
                if h.starts_with("magnet:") && magnet.is_empty() {
                    magnet = h.to_string();
                } else if h.ends_with(".torrent") && torrent.is_empty() {
                    torrent = if h.starts_with("http") {
                        h.to_string()
                    } else {
                        format!("https://animetosho.org{h}")
                    };
                } else if a
                    .value()
                    .attr("class")
                    .unwrap_or_default()
                    .split_whitespace()
                    .any(|class| class == "website")
                {
                    website = absolute_detail_url("https://animetosho.org", h);
                } else if link.is_empty()
                    && (h.starts_with("/view/")
                        || h.starts_with("https://animetosho.org/view/")
                        || h.starts_with("http://animetosho.org/view/"))
                {
                    link = absolute_detail_url("https://animetosho.org", h);
                }
            }
        }

        let sealee = entry
            .select(span_sel)
            .next()
            .and_then(|s| s.value().attr("title"))
            .unwrap_or("")
            .to_string();

        let (seeders, leechers) = parse_seeders_leechers(&sealee);

        items.push(NyaaItem {
            title,
            magnet,
            torrent,
            size,
            seeders,
            leechers,
            category: String::new(),
            link: if link.is_empty() {
                website.clone()
            } else {
                link
            },
            website,
            date: String::new(),
        });
    }

    items
}

fn parse_nyaa_entries(html: &str) -> Vec<NyaaItem> {
    let doc = Html::parse_document(html);
    let row_sel = &*NYAA_ROW_SEL;
    let td_sel = &*CELL_SEL;
    let a_sel = &*ANCHOR_SEL;

    let mut items = Vec::with_capacity(64);

    for row in doc.select(row_sel) {
        let tds: Vec<_> = row.select(td_sel).collect();
        if tds.len() < 8 {
            continue;
        }

        let title_a = tds[1].select(a_sel).last();

        let mut title = title_a
            .and_then(|a| a.value().attr("title"))
            .map(|t| t.trim().to_string())
            .unwrap_or_default();

        if title.is_empty() {
            title = title_a
                .map(|a| a.text().collect::<String>().trim().to_string())
                .unwrap_or_default();
        }

        let link = title_a
            .and_then(|a| a.value().attr("href"))
            .unwrap_or_default()
            .to_string();

        if !is_valid_torrent(&title, &link) {
            continue;
        }

        if title.to_lowercase().ends_with("comment")
            || title.to_lowercase().ends_with("comments")
            || title.eq_ignore_ascii_case("comment")
            || title.eq_ignore_ascii_case("comments")
            || title.eq_ignore_ascii_case("no comments")
            || title.eq_ignore_ascii_case("1 comment")
        {
            continue;
        }

        let magnet = tds[2]
            .select(a_sel)
            .find_map(|a| {
                let h = a.value().attr("href")?;
                if h.starts_with("magnet:") {
                    Some(h.to_string())
                } else {
                    None
                }
            })
            .unwrap_or_default();

        let torrent = tds[2]
            .select(a_sel)
            .find_map(|a| {
                let h = a.value().attr("href")?;
                if h.ends_with(".torrent") {
                    Some(format!("https://nyaa.si{h}"))
                } else {
                    None
                }
            })
            .unwrap_or_default();

        let size = tds[3].text().collect::<String>().trim().to_string();

        let date = tds
            .get(4)
            .map(|cell| cell.text().collect::<String>().trim().to_string())
            .unwrap_or_default();

        let seeders = tds[5]
            .text()
            .collect::<String>()
            .trim()
            .parse()
            .unwrap_or(0);

        let leechers = tds[6]
            .text()
            .collect::<String>()
            .trim()
            .parse()
            .unwrap_or(0);

        let torrent_url = if link.starts_with('/') {
            format!("https://nyaa.si{link}")
        } else {
            link
        };

        items.push(NyaaItem {
            title,
            magnet,
            torrent,
            size,
            seeders,
            leechers,
            category: String::new(),
            link: torrent_url,
            website: String::new(),
            date,
        });
    }

    items
}

fn rutracker_absolute_url(href: &str) -> String {
    let href = href.trim();
    let path = href.trim_start_matches('/');
    if ["viewtopic.php", "viewtorrent.php", "tracker.php", "dl.php"]
        .iter()
        .any(|prefix| path.starts_with(prefix))
    {
        return format!("https://rutracker.org/forum/{path}");
    }
    absolute_detail_url("https://rutracker.org", href)
}

fn parse_rutracker_entries(html: &str) -> Vec<NyaaItem> {
    let doc = Html::parse_document(html);
    let row_sel = &*RUTRACKER_ROW_SEL;
    let td_sel = &*CELL_SEL;
    let topic_sel = &*RUTRACKER_TOPIC_SEL;
    let seed_sel = &*RUTRACKER_SEED_SEL;
    let leech_sel = &*RUTRACKER_LEECH_SEL;

    let mut items = Vec::with_capacity(64);

    for row in doc.select(row_sel) {
        let tds: Vec<_> = row.select(td_sel).collect();
        let topic_anchor = row.select(topic_sel).find(|anchor| {
            anchor
                .value()
                .attr("data-topic_id")
                .is_some_and(|value| !value.is_empty())
        });
        let topic_id = topic_anchor
            .and_then(|anchor| anchor.value().attr("data-topic_id"))
            .or_else(|| row.value().attr("data-topic_id"))
            .or_else(|| {
                row.value()
                    .attr("id")
                    .and_then(|id| id.strip_prefix("trs-tr-"))
            })
            .unwrap_or_default()
            .to_string();
        if topic_id.is_empty() {
            continue;
        }

        let title = topic_anchor
            .map(|anchor| anchor.text().collect::<String>())
            .or_else(|| {
                tds.get(3)
                    .and_then(|cell| cell.select(topic_sel).next())
                    .map(|anchor| anchor.text().collect::<String>())
            })
            .map(|title| title.trim().to_string())
            .filter(|title| !title.is_empty());
        let Some(title) = title else { continue };

        let link = topic_anchor
            .and_then(|anchor| anchor.value().attr("href"))
            .map(rutracker_absolute_url)
            .filter(|href| !href.is_empty())
            .unwrap_or_else(|| format!("https://rutracker.org/forum/viewtopic.php?t={topic_id}"));

        let cell_text = |index: usize| {
            tds.get(index)
                .map(|cell| cell.text().collect::<String>())
                .unwrap_or_default()
        };
        let size = cell_text(5).replace(['\u{a0}', '↓'], "").trim().to_string();
        let seeders = row
            .select(seed_sel)
            .next()
            .map(|cell| parse_rus_number(&cell.text().collect::<String>()))
            .filter(|value| *value > 0)
            .unwrap_or_else(|| parse_rus_number(&cell_text(6)));
        let leechers = row
            .select(leech_sel)
            .next()
            .map(|cell| parse_rus_number(&cell.text().collect::<String>()))
            .filter(|value| *value > 0)
            .unwrap_or_else(|| parse_rus_number(&cell_text(7)));

        items.push(NyaaItem {
            title,
            magnet: String::new(),
            torrent: String::new(),
            size,
            seeders,
            leechers,
            category: topic_id,
            link,
            website: String::new(),
            date: String::new(),
        });
    }

    items
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn search_erairaws(
    query: String,
    encoding: Option<String>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<NyaaItem>, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);

    let search_query = match encoding.as_deref() {
        None | Some("" | "all") => format!("{query} erai-raws"),
        Some(enc) => format!("{query} erai-raws {enc}"),
    };

    run_source("erai-raws", || async {
        let client = build_client_inner(
            30,
            false,
            false,
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
            proxy.as_deref(),
        )
        .map_err(ScraperError::permanent)?;
        retry_scraper(3, || async {
            let _slot = acquire_scraper_slot()
                .await
                .map_err(ScraperError::network)?;
            let resp = client
                .get("https://animetosho.org/search")
                .query(&[("q", &search_query)])
                .send()
                .await
                .map_err(|e| ScraperError::network(format!("Request failed: {e}")))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let code = status.as_u16();
                return Err(if status == 429 {
                    ScraperError::transient(format!("Search page returned HTTP {code}"), false)
                } else if status.is_server_error() {
                    ScraperError::transient(format!("Search page returned HTTP {code}"), true)
                } else {
                    ScraperError::permanent(format!("Search page returned HTTP {code}"))
                });
            }

            let bytes = match read_body_capped(resp, MAX_SEARCH_RESPONSE_BYTES).await {
                Ok(bytes) => bytes,
                Err(CappedBodyError::TooLarge) => {
                    return Err(ScraperError::permanent(
                        "Search page is too large to display safely",
                    ));
                }
                Err(CappedBodyError::Read(error)) => {
                    return Err(ScraperError::network(format!("Read error: {error}")));
                }
            };
            let html = String::from_utf8_lossy(&bytes);

            if is_cloudflare_challenge(&html) {
                return Err(ScraperError::blocked(cloudflare_blocked_error(
                    "animetosho.org",
                )));
            }
            html_page_error("AnimeTosho", &html)?;
            Ok(parse_entries(&html))
        })
        .await
    })
    .await
}

fn normalize_nyaa_sort(sort: Option<String>) -> Option<String> {
    sort.map(|value| {
        if value == "date" {
            "id".to_string()
        } else {
            value
        }
    })
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn search_nyaa(
    query: String,
    page: Option<u32>,
    sort: Option<String>,
    order: Option<String>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<NyaaItem>, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    search_nyaa_impl(
        "nyaa",
        "https://nyaa.si/",
        "1_0",
        query,
        page,
        normalize_nyaa_sort(sort),
        order,
        nyaa_json_to_item,
        parse_nyaa_entries,
        proxy.as_deref(),
    )
    .await
}

fn sukebei_json_to_item(item: NyaaJsonItem) -> Option<NyaaItem> {
    if !is_valid_torrent(&item.name, &item.url) {
        return None;
    }

    let size_str = match &item.size {
        serde_json::Value::Number(n) => n.as_f64().map_or_else(String::new, format_file_size),
        serde_json::Value::String(s) => s.clone(),
        _ => String::new(),
    };

    Some(NyaaItem {
        title: item.name,
        magnet: item.magnet,
        torrent: if item.torrent.starts_with("http") {
            item.torrent
        } else {
            format!("https://sukebei.nyaa.si{}", item.torrent)
        },
        size: size_str,
        seeders: item.seeders,
        leechers: item.leechers,
        category: String::new(),
        link: format!("https://sukebei.nyaa.si{}", item.url),
        website: String::new(),
        date: String::new(),
    })
}

fn parse_sukebei_entries(html: &str) -> Vec<NyaaItem> {
    let doc = Html::parse_document(html);
    let row_sel = &*NYAA_ROW_SEL;
    let td_sel = &*CELL_SEL;
    let a_sel = &*ANCHOR_SEL;

    let mut items = Vec::with_capacity(64);

    for row in doc.select(row_sel) {
        let tds: Vec<_> = row.select(td_sel).collect();
        if tds.len() < 8 {
            continue;
        }

        let title_a = tds[1].select(a_sel).next();

        let mut title = title_a
            .and_then(|a| a.value().attr("title"))
            .map(|t| t.trim().to_string())
            .unwrap_or_default();

        if title.is_empty() {
            title = title_a
                .map(|a| a.text().collect::<String>().trim().to_string())
                .unwrap_or_default();
        }

        let link = title_a
            .and_then(|a| a.value().attr("href"))
            .unwrap_or_default()
            .to_string();

        if !is_valid_torrent(&title, &link) {
            continue;
        }

        let lower = title.to_lowercase();
        if lower.ends_with("comment")
            || lower.ends_with("comments")
            || lower == "comment"
            || lower == "comments"
            || lower == "no comments"
            || lower == "1 comment"
        {
            continue;
        }

        let magnet = tds[2]
            .select(a_sel)
            .find_map(|a| {
                let h = a.value().attr("href")?;
                if h.starts_with("magnet:") {
                    Some(h.to_string())
                } else {
                    None
                }
            })
            .unwrap_or_default();

        let torrent = tds[2]
            .select(a_sel)
            .find_map(|a| {
                let h = a.value().attr("href")?;
                if h.ends_with(".torrent") {
                    Some(if h.starts_with("http") {
                        h.to_string()
                    } else {
                        format!("https://sukebei.nyaa.si{h}")
                    })
                } else {
                    None
                }
            })
            .unwrap_or_default();

        let size = tds[3].text().collect::<String>().trim().to_string();

        let date = tds
            .get(4)
            .map(|cell| cell.text().collect::<String>().trim().to_string())
            .unwrap_or_default();

        let seeders = tds[5]
            .text()
            .collect::<String>()
            .trim()
            .parse()
            .unwrap_or(0);

        let leechers = tds[6]
            .text()
            .collect::<String>()
            .trim()
            .parse()
            .unwrap_or(0);

        let torrent_url = if link.starts_with('/') {
            format!("https://sukebei.nyaa.si{link}")
        } else {
            link
        };

        items.push(NyaaItem {
            title,
            magnet,
            torrent,
            size,
            seeders,
            leechers,
            category: String::new(),
            link: torrent_url,
            website: String::new(),
            date,
        });
    }

    items
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn search_sukebei(
    query: String,
    page: Option<u32>,
    sort: Option<String>,
    order: Option<String>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<NyaaItem>, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    search_nyaa_impl(
        "sukebei",
        "https://sukebei.nyaa.si/",
        "0_0",
        query,
        page,
        normalize_nyaa_sort(sort),
        order,
        sukebei_json_to_item,
        parse_sukebei_entries,
        proxy.as_deref(),
    )
    .await
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn search_rutracker(
    app_handle: tauri::AppHandle,
    query: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<NyaaItem>, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    run_source("rutracker", || async {
        let cookies = load_rutracker_cookies(&app_handle);
        if cookies.is_empty() {
            return Err(ScraperError::auth(
                "Not authenticated. Please login to rutracker first.",
            ));
        }

        let search_url = format!(
            "https://rutracker.org/forum/tracker.php?nm={}",
            url_encode(&query)
        );
        let browser_response = if proxy.is_none() {
            rutracker_browser_fetch(&app_handle, &search_url)
                .await
                .map_err(classify_browser_error)?
        } else {
            None
        };
        let (status, bytes) = if let Some(response) = browser_response {
            (response.status, response.body)
        } else {
            let user_agent = load_rutracker_user_agent(&app_handle)
                .unwrap_or_else(|| RUTRACKER_DEFAULT_UA.to_string());
            let client = build_client_inner(30, false, true, &user_agent, proxy.as_deref())
                .map_err(ScraperError::permanent)?;
            let _slot = acquire_scraper_slot()
                .await
                .map_err(ScraperError::network)?;
            let resp = client
                .get("https://rutracker.org/forum/tracker.php")
                .header("Cookie", cookies_to_header(&cookies))
                .header("Referer", "https://rutracker.org/forum/tracker.php")
                .query(&[("nm", query.as_str())])
                .send()
                .await
                .map_err(|e| ScraperError::network(format!("Rutracker search failed: {e}")))?;
            let status = resp.status().as_u16();
            let bytes = match read_body_capped(resp, MAX_SEARCH_RESPONSE_BYTES).await {
                Ok(bytes) => bytes,
                Err(CappedBodyError::TooLarge) => {
                    return Err(ScraperError::permanent(
                        "Rutracker search page is too large to display safely",
                    ));
                }
                Err(CappedBodyError::Read(error)) => {
                    return Err(ScraperError::network(format!(
                        "Rutracker search read failed: {error}"
                    )));
                }
            };
            (status, bytes)
        };
        let html = decode_rutracker_page(&bytes);

        if !(200..300).contains(&status) {
            if is_rutracker_challenge(&html) {
                return Err(ScraperError::blocked(rutracker_challenge_error()));
            }
            return Err(if status == 401 || status == 403 {
                ScraperError::auth("Rutracker session is not valid. Please login again.")
            } else if status == 429 {
                ScraperError::transient(
                    "Rutracker rate limit exceeded. Try again later.",
                    false,
                )
            } else if (500..600).contains(&status) {
                ScraperError::network(format!("Rutracker search returned HTTP {status}"))
            } else {
                ScraperError::permanent(format!("Rutracker search returned HTTP {status}"))
            });
        }

        if is_rutracker_challenge(&html) {
            return Err(ScraperError::blocked(rutracker_challenge_error()));
        }
        match classify_html_page(&html) {
            PageShape::Valid => Ok(parse_rutracker_entries(&html)),
            PageShape::Login => Err(ScraperError::auth(
                "Rutracker session is not valid. Please login again.",
            )),
            PageShape::Malformed => Err(ScraperError::permanent(
                "Rutracker returned a malformed search page",
            )),
        }
    })
    .await
}

fn classify_browser_error(message: String) -> ScraperError {
    if message.contains("too large") {
        ScraperError::permanent(message)
    } else {
        ScraperError::network(message)
    }
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn search_nekobt(
    app_handle: tauri::AppHandle,
    query: String,
    page: Option<u32>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<NyaaItem>, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    run_source("nekobt", || async {
        let key = load_nekobt_api_key(&app_handle);
        if key.is_empty() {
            return Err(ScraperError::auth(
                "Not authenticated. Please enter your nekoBT API key first.",
            ));
        }

        if query.trim().is_empty() {
            return Err(ScraperError::permanent("Search query is empty"));
        }

        let client = build_client_inner(30, false, false, "iluhaAnime/1.0", proxy.as_deref())
            .map_err(ScraperError::permanent)?;
        let page = page.unwrap_or(1);
        let offset = (u64::from(page).saturating_sub(1)) * 20;
        let limit = 20u64;

        retry_scraper(3, || async {
            let _slot = acquire_scraper_slot()
                .await
                .map_err(ScraperError::network)?;
            let resp = client
                .get("https://nekobt.to/api/v1/torrents/search")
                .header("Cookie", format!("ssid={key}"))
                .query(&[
                    ("query", query.trim()),
                    ("limit", &limit.to_string()),
                    ("offset", &offset.to_string()),
                    ("sort_by", "seeders"),
                ])
                .send()
                .await
                .map_err(|e| ScraperError::network(format!("nekoBT search failed: {e}")))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let code = status.as_u16();
                return Err(if code == 401 || code == 403 {
                    ScraperError::auth("nekoBT API key is invalid or expired. Enter a new API key.")
                } else if code == 429 {
                    ScraperError::transient("nekoBT rate limit exceeded. Try again later.", false)
                } else if status.is_server_error() {
                    ScraperError::transient(format!("nekoBT вернул HTTP {code}"), true)
                } else {
                    ScraperError::permanent(format!("nekoBT вернул HTTP {code}"))
                });
            }

            let bytes = match read_body_capped(resp, MAX_SEARCH_RESPONSE_BYTES).await {
                Ok(bytes) => bytes,
                Err(CappedBodyError::TooLarge) => {
                    return Err(ScraperError::permanent(
                        "nekoBT response is too large to display safely",
                    ));
                }
                Err(CappedBodyError::Read(error)) => {
                    return Err(ScraperError::network(format!("Read error: {error}")));
                }
            };
            let response: NekoBtSearchResponse = serde_json::from_slice(&bytes)
                .map_err(|_| ScraperError::permanent("nekoBT returned an invalid response"))?;

            if response.error {
                let msg = response
                    .message
                    .unwrap_or_else(|| "Unknown error".to_string());
                return Err(classify_nekobt_api_error(&msg));
            }

            let items: Vec<NyaaItem> = response
                .data
                .results
                .into_iter()
                .map(|t| {
                    let size = if t.filesize.is_empty() {
                        String::new()
                    } else if let Ok(bytes) = t.filesize.parse::<f64>() {
                        format_file_size(bytes)
                    } else {
                        t.filesize
                    };

                    let seeders = t.seeders.parse().unwrap_or(0);
                    let leechers = t.leechers.parse().unwrap_or(0);

                    let id = t.id;

                    NyaaItem {
                        title: t.title,
                        magnet: t.magnet,
                        torrent: String::new(),
                        size,
                        seeders,
                        leechers,
                        category: id.clone(),
                        link: format!("https://nekobt.to/torrents/{id}"),
                        website: String::new(),
                        date: String::new(),
                    }
                })
                .collect();

            Ok(items)
        })
        .await
    })
    .await
}

fn classify_nekobt_api_error(message: &str) -> ScraperError {
    let lower = message.to_ascii_lowercase();
    let auth_markers = [
        "unauthorized",
        "forbidden",
        "api key",
        "api-key",
        "authentication",
        "invalid token",
        "session",
        "login",
    ];
    if auth_markers.iter().any(|marker| lower.contains(marker)) {
        ScraperError::auth("nekoBT API key is invalid or expired. Enter a new API key.")
    } else {
        ScraperError::permanent(format!("nekoBT error: {message}"))
    }
}
fn source_test_url(source: &str) -> Option<&'static str> {
    match source {
        "erai-raws" => Some("https://animetosho.org/"),
        "rutracker" => Some("https://rutracker.org/forum/index.php"),
        "nyaa" => Some("https://nyaa.si/"),
        "nekobt" => Some("https://nekobt.to/"),
        "sukebei" => Some("https://sukebei.nyaa.si/"),
        _ => None,
    }
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn test_source_connection(
    source: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    let url = source_test_url(&source)
        .ok_or_else(|| format!("Unknown source: {source}"))?
        .to_string();
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    reset_source(&source);
    let source_key = source.clone();
    run_source(&source_key, || async {
        let client = if source == "rutracker" {
            build_rutracker_client(proxy.as_deref())
        } else {
            build_client_inner(
                10,
                false,
                false,
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
                proxy.as_deref(),
            )
        }
        .map_err(ScraperError::permanent)?;
        let start = Instant::now();
        let resp = client.get(&url).send().await.map_err(|e| {
            let msg = e.to_string();
            if msg.contains("proxy") || msg.contains("Proxy") || msg.contains("tunnel") {
                ScraperError::network(format!("Proxy error: {msg}"))
            } else {
                ScraperError::network(format!("Connection failed: {msg}"))
            }
        })?;
        let elapsed = start.elapsed().as_millis();
        let status_value = resp.status();
        let status = status_value.as_u16();
        let ok = status_value.is_success();
        let bytes = match read_body_capped(resp, MAX_SEARCH_RESPONSE_BYTES).await {
            Ok(bytes) => bytes,
            Err(CappedBodyError::TooLarge) => {
                return Err(ScraperError::permanent(
                    "Source page is too large to check",
                ));
            }
            Err(CappedBodyError::Read(error)) => {
                return Err(ScraperError::network(format!("Read error: {error}")));
            }
        };
        if source == "rutracker" {
            if is_rutracker_challenge(&decode_rutracker_page(&bytes)) {
                return Err(ScraperError::blocked(rutracker_challenge_error()));
            }
        } else if is_cloudflare_challenge(&String::from_utf8_lossy(&bytes)) {
            return Err(ScraperError::blocked(cloudflare_blocked_error(
                host_from_url(&url),
            )));
        }
        if ok {
            Ok(format!("OK {elapsed}ms (HTTP {status})"))
        } else if status == 403 || status == 429 {
            Ok(format!("OK {elapsed}ms (HTTP {status} - reachable)"))
        } else if (400..500).contains(&status) {
            Err(ScraperError::permanent(format!(
                "HTTP {status} after {elapsed}ms"
            )))
        } else if (500..600).contains(&status) {
            Err(ScraperError::transient(
                format!("Server error HTTP {status} after {elapsed}ms"),
                true,
            ))
        } else {
            Ok(format!("OK {elapsed}ms (HTTP {status})"))
        }
    })
    .await
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::scrapers::resilience::ErrorClass;

    #[test]
    fn nyaa_parser_reads_date_column() {
        let html = r#"
            <table class="torrent-list"><tbody>
              <tr class="default">
                <td><a href="/?c=1_2">Anime</a></td>
                <td><a href="/view/1" title="[Group] Show [1080p]">[Group] Show [1080p]</a></td>
                <td><a href="magnet:?xt=urn:btih:ABC">magnet</a> <a href="/download/1.torrent">dl</a></td>
                <td>1.2 GiB</td>
                <td>2024-05-01 13:37</td>
                <td>42</td>
                <td>7</td>
                <td><a href="/view/1#comments">3 comments</a></td>
              </tr>
            </tbody></table>
        "#;
        let items = parse_nyaa_entries(html);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].title, "[Group] Show [1080p]");
        assert_eq!(items[0].date, "2024-05-01 13:37");
        assert_eq!(items[0].seeders, 42);
    }

    #[test]
    fn rutracker_search_parser_accepts_current_topic_rows() {
        let html = r#"
            <table>
              <tr id="trs-tr-6783649">
                <td></td><td></td><td></td>
                <td><a data-topic_id="6783649" href="viewtopic.php?t=6783649">[Anime] Example release [1080p]</a></td>
                <td></td><td>12.4 GiB</td>
                <td class="seedmed">42</td><td class="leechmed">7</td>
              </tr>
            </table>
        "#;
        let items = parse_rutracker_entries(html);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].category, "6783649");
        assert_eq!(items[0].title, "[Anime] Example release [1080p]");
        assert_eq!(items[0].size, "12.4 GiB");
        assert_eq!(items[0].seeders, 42);
        assert_eq!(items[0].leechers, 7);
        assert_eq!(
            items[0].link,
            "https://rutracker.org/forum/viewtopic.php?t=6783649"
        );
    }

    #[test]
    fn test_parse_rus_number_digits() {
        assert_eq!(parse_rus_number("1234"), 1234);
    }

    #[test]
    fn test_parse_rus_number_with_spaces() {
        assert_eq!(parse_rus_number("1 234"), 1234);
    }

    #[test]
    fn test_parse_rus_number_with_comma() {
        assert_eq!(parse_rus_number("1,234"), 1234);
    }

    #[test]
    fn test_parse_rus_number_empty() {
        assert_eq!(parse_rus_number(""), 0);
    }

    #[test]
    fn test_parse_rus_number_with_text() {
        assert_eq!(parse_rus_number("N/A"), 0);
        assert_eq!(parse_rus_number("~500"), 500);
    }

    #[test]
    fn test_parse_rus_number_non_ascii_digits() {
        assert_eq!(parse_rus_number("١٢٣"), 0);
    }

    #[test]
    fn parse_erai_entries_normalizes_relative_source_links() {
        let html = r#"
            <div class="home_list_entry">
              <div class="link"><a> [Erai-Raws] Example Title </a></div>
              <a class="website muted" href="http://animetosho.org/view/12345">source</a>
              <a href="magnet:?xt=urn:btih:ABC">magnet</a>
              <div class="size">1 GiB</div>
            </div>
        "#;
        let items = parse_entries(html);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].link, "https://animetosho.org/view/12345");
        assert_eq!(
            absolute_detail_url("https://animetosho.org", "//animetosho.org/view/2"),
            "https://animetosho.org/view/2"
        );
        assert_eq!(
            absolute_detail_url("https://animetosho.org", "http://animetosho.org/view/3"),
            "https://animetosho.org/view/3"
        );
        assert_eq!(
            absolute_detail_url(
                "https://animetosho.org",
                "http://animetosho.org.evil/view/3"
            ),
            "http://animetosho.org.evil/view/3"
        );
        assert_eq!(
            absolute_detail_url("https://animetosho.org", "javascript:alert(1)"),
            ""
        );
    }

    #[test]
    fn erai_results_keep_mirror_details_and_original_release_url() {
        let html = r#"
            <div class="home_list_entry">
              <div class="link"><a href="/view/release.n123">[Erai-raws] Release</a></div>
              <a class="website" href="https://www.erai-raws.info/episodes/release/">Website</a>
              <a href="magnet:?xt=urn:btih:ABC">Magnet</a>
              <a href="/download/release.torrent">Torrent</a>
              <div class="size">1 GiB</div>
            </div>
        "#;
        let items = parse_entries(html);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].link, "https://animetosho.org/view/release.n123");
        assert_eq!(
            items[0].website,
            "https://www.erai-raws.info/episodes/release/"
        );
    }
    #[test]
    fn connection_test_covers_every_search_source() {
        assert_eq!(
            source_test_url("erai-raws"),
            Some("https://animetosho.org/")
        );
        assert_eq!(
            source_test_url("rutracker"),
            Some("https://rutracker.org/forum/index.php")
        );
        assert_eq!(source_test_url("nyaa"), Some("https://nyaa.si/"));
        assert_eq!(source_test_url("nekobt"), Some("https://nekobt.to/"));
        assert_eq!(source_test_url("sukebei"), Some("https://sukebei.nyaa.si/"));
        assert_eq!(source_test_url("unknown"), None);
    }

    #[test]
    fn response_classification_distinguishes_json_html_and_login_pages() {
        assert_eq!(first_non_whitespace_byte(b" \r\n\t{"), Some(b'{'));
        assert_eq!(first_non_whitespace_byte(b""), None);
        let login = r#"<html><body><form action="login.php"><input name="login_username"></form></body></html>"#;
        let login_error = html_page_error("rutracker", login).expect_err("login page");
        assert_eq!(login_error.class, ErrorClass::Permanent);
        assert!(login_error.message.contains("login page"));
        let malformed = html_page_error("nyaa", "short").expect_err("malformed page");
        assert_eq!(malformed.class, ErrorClass::Permanent);
        assert!(malformed.message.contains("malformed page"));
        let valid = "<html><body><table><tr><td>topic</td></tr></table></body></html>";
        assert!(html_page_error("nyaa", valid).is_ok());
    }

    #[test]
    fn browser_and_nekobt_errors_keep_their_classes() {
        let oversized = classify_browser_error("response body is too large".to_string());
        assert_eq!(oversized.class, ErrorClass::Permanent);
        let network = classify_browser_error("connection reset".to_string());
        assert_eq!(network.class, ErrorClass::Network);
        let auth = classify_nekobt_api_error("401 Unauthorized: invalid api key");
        assert_eq!(auth.class, ErrorClass::Auth);
        let permanent = classify_nekobt_api_error("unexpected payload");
        assert_eq!(permanent.class, ErrorClass::Permanent);
        assert!(permanent.message.contains("unexpected payload"));
    }
}
