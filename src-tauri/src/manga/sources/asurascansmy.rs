use super::{OnceLock, Arc, SourceClient, SourceError, source_client, Duration, Value, read_body, Client, valid_dex_id, non_empty, MangaSearchHit, allowed_cover, ExternalIds, MangaSearchPage, same_person_name, normalized_person_name, MangaPersonSearch, MangaSource, empty_page, MangaChapter, chapter_key, MangaDetails};

use reqwest::{header, Url};
use std::collections::HashSet;

pub(in crate::manga) const SITE: &str = "https://asurascans.my";
pub(in crate::manga) const API: &str = "https://api.asurascans.my/v2";
pub(in crate::manga) const CDN: &str = "static.asurascans.my";
pub(in crate::manga) const WEB_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";
const ASTRO_STATE_ID: &str = "id=\"it-astro-state\"";
const NANOSTORES_KEY: &str = "@inox-tools/request-nanostores";

static ASURASCANS_MY_CLIENT: OnceLock<Result<Arc<SourceClient>, SourceError>> = OnceLock::new();

pub(in crate::manga) fn client(proxy: Option<&str>) -> Result<Arc<SourceClient>, SourceError> {
    source_client(
        &ASURASCANS_MY_CLIENT,
        "asurascansmy",
        Duration::from_secs(1),
        proxy,
    )
}

pub(in crate::manga) const fn referer() -> &'static str {
    "https://asurascans.my/"
}

pub(in crate::manga) fn with_web_headers(
    request: reqwest::RequestBuilder,
) -> reqwest::RequestBuilder {
    request
        .header(header::USER_AGENT, WEB_UA)
        .header(header::REFERER, referer())
}

fn api_request_anonymous(client: &SourceClient, path: &str) -> reqwest::RequestBuilder {
    with_web_headers(client.client.get(format!("{API}{path}")))
        .header(header::ACCEPT, "application/json")
        .header(header::ORIGIN, SITE)
}

fn auth_token() -> Option<String> {
    crate::auth::load_asurascansmy_session()
        .map(|session| session.token.trim().to_owned())
        .filter(|token| !token.is_empty())
}

pub(in crate::manga) fn api_request(client: &SourceClient, path: &str) -> reqwest::RequestBuilder {
    let request = api_request_anonymous(client, path);
    match auth_token() {
        Some(token) => request.header(header::AUTHORIZATION, format!("Bearer {token}")),
        None => request,
    }
}

/// Public endpoints stay usable when a saved token has expired: retry once
/// without the Authorization header after a 401 response.
async fn send_public(
    client: &SourceClient,
    request: reqwest::RequestBuilder,
) -> Result<reqwest::Response, SourceError> {
    let request = request.build().map_err(|_| SourceError::Network)?;
    let retry = if request.headers().contains_key(header::AUTHORIZATION) {
        request.try_clone()
    } else {
        None
    };
    match client.send_built(request).await {
        Ok(response) => Ok(response),
        Err(SourceError::AuthRequired) if retry.is_some() => {
            let mut retry = retry.ok_or(SourceError::AuthRequired)?;
            retry.headers_mut().remove(header::AUTHORIZATION);
            client.send_built(retry).await
        }
        Err(error) => Err(error),
    }
}

async fn api_json(
    client: &SourceClient,
    request: reqwest::RequestBuilder,
) -> Result<Value, SourceError> {
    let response = send_public(client, request).await?;
    let bytes = read_body(response).await?;
    serde_json::from_slice(&bytes).map_err(|_| SourceError::Parse)
}

pub(super) fn catalog_probe(client: &Client) -> reqwest::RequestBuilder {
    with_web_headers(client.get(format!("{API}/books")))
        .header(header::ACCEPT, "application/json")
        .query(&[("page", "0"), ("size", "1")])
}

pub(in crate::manga) fn valid_slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 160
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

pub(in crate::manga) fn valid_chapter_id(value: &str) -> bool {
    valid_dex_id(value)
}

pub(in crate::manga) fn status_api(value: &str) -> Option<&'static str> {
    match value {
        "ongoing" => Some("ONGOING"),
        "completed" => Some("DONE"),
        "frozen" => Some("FROZEN"),
        "announced" => Some("ANNOUNCE"),
        _ => None,
    }
}

pub(in crate::manga) fn country_api(value: &str) -> Option<&'static str> {
    match value {
        "korea" => Some("KOREA"),
        "japan" => Some("JAPAN"),
        "china" => Some("CHINA"),
        "other" => Some("OTHER"),
        _ => None,
    }
}

pub(in crate::manga) fn cookie_header() -> Option<String> {
    let session = crate::auth::load_asurascansmy_session()?;
    if session.cookies.is_empty() {
        return None;
    }
    let mut pairs: Vec<(String, String)> = session.cookies.into_iter().collect();
    pairs.sort_by(|left, right| left.0.cmp(&right.0));
    Some(
        pairs
            .into_iter()
            .map(|(name, value)| format!("{name}={value}"))
            .collect::<Vec<_>>()
            .join("; "),
    )
}

fn book_title(row: &Value) -> Option<String> {
    non_empty(&row["name"]["en"])
        .or_else(|| non_empty(&row["name"]["ru"]))
        .or_else(|| non_empty(&row["name"]["original"]))
}

fn book_aliases(row: &Value, title: &str) -> Vec<String> {
    let mut aliases = Vec::new();
    let push = |aliases: &mut Vec<String>, value: Option<String>| {
        if let Some(value) = value {
            if value != title && !aliases.iter().any(|alias| alias == &value) {
                aliases.push(value);
            }
        }
    };
    if let Some(rows) = row["altNames"].as_array() {
        for value in rows {
            push(
                &mut aliases,
                value
                    .as_str()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(str::to_owned)
                    .or_else(|| non_empty(&value["name"])),
            );
        }
    }
    for key in ["ru", "original", "en"] {
        push(&mut aliases, non_empty(&row["name"][key]));
    }
    aliases.truncate(50);
    aliases
}

fn content_rating(row: &Value) -> &'static str {
    match row["contentStatus"]
        .as_str()
        .unwrap_or_default()
        .to_ascii_uppercase()
        .as_str()
    {
        "PORNOGRAPHIC" => "pornographic",
        "EROTIC" => "erotica",
        "UNSAFE" => "suggestive",
        _ => "safe",
    }
}

fn map_status(value: Option<&str>) -> Option<String> {
    let raw = value?.trim();
    if raw.is_empty() {
        return None;
    }
    Some(
        match raw.to_ascii_uppercase().as_str() {
            "ONGOING" => "ongoing",
            "DONE" | "COMPLETED" => "completed",
            "FROZEN" | "HIATUS" => "frozen",
            "ANNOUNCE" | "ANNOUNCED" => "announced",
            _ => raw,
        }
        .to_owned(),
    )
}

fn book_hit(row: &Value, nsfw: bool, allow_rx: bool) -> Option<MangaSearchHit> {
    let slug = row["slug"].as_str().filter(|slug| valid_slug(slug))?;
    let title = book_title(row)?;
    let rating = content_rating(row);
    if rating == "pornographic" && !(nsfw && allow_rx) {
        return None;
    }
    if rating == "erotica" && !nsfw {
        return None;
    }
    Some(MangaSearchHit {
        id: slug.to_owned(),
        title: title.clone(),
        cover: row["poster"]
            .as_str()
            .and_then(|value| allowed_cover(value, CDN)),
        status: map_status(row["status"].as_str()),
        chapters: row["chaptersCount"]
            .as_u64()
            .and_then(|count| u32::try_from(count).ok())
            .filter(|count| *count > 0),
        suggestive: !nsfw && rating == "suggestive",
        rating: rating.to_owned(),
        aliases: book_aliases(row, &title),
        external_ids: ExternalIds::default(),
        web_url: None,
    })
}

pub(in crate::manga) async fn books_page(
    client: &SourceClient,
    request: reqwest::RequestBuilder,
    page: u32,
    size: u32,
    nsfw: bool,
    allow_rx: bool,
) -> Result<MangaSearchPage, SourceError> {
    let response = send_public(client, request).await?;
    let total = response
        .headers()
        .get("x-estimated-total-hits")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.trim().parse::<u64>().ok());
    let bytes = read_body(response).await?;
    let body: Value = serde_json::from_slice(&bytes).map_err(|_| SourceError::Parse)?;
    let rows = body.as_array().ok_or(SourceError::Parse)?;
    let items = rows
        .iter()
        .filter_map(|row| book_hit(row, nsfw, allow_rx))
        .collect();
    let has_next = total.map_or(rows.len() >= size as usize, |total| {
        u64::from(page) * u64::from(size) < total
    });
    Ok(MangaSearchPage { items, has_next })
}

pub(in crate::manga) async fn search(
    query: &str,
    page: u32,
    page_size: u32,
    nsfw: bool,
    allow_rx: bool,
    proxy: Option<&str>,
) -> Result<MangaSearchPage, SourceError> {
    let client = client(proxy)?;
    let size = page_size.clamp(1, 60);
    let mut request = api_request(&client, "/books").query(&[
        ("page", (page.saturating_sub(1)).to_string()),
        ("size", size.to_string()),
        ("sort", "viewsCount,desc".to_owned()),
    ]);
    if !query.is_empty() {
        request = request.query(&[("search", query)]);
    }
    books_page(&client, request, page, size, nsfw, allow_rx).await
}

fn label_rows(body: &Value, authorized: bool) -> Result<Vec<(String, String)>, SourceError> {
    let rows = body.as_array().ok_or(SourceError::Parse)?;
    Ok(rows
        .iter()
        .filter_map(|row| {
            if row["hideForUnauthorized"].as_bool() == Some(true) && !authorized {
                return None;
            }
            let slug = row["slug"].as_str().filter(|slug| valid_slug(slug))?;
            let name = non_empty(&row["name"])?;
            Some((slug.to_owned(), name))
        })
        .collect())
}

pub(in crate::manga) async fn labels(
    client: &SourceClient,
) -> Result<Vec<(String, String)>, SourceError> {
    let body = api_json(client, api_request(client, "/labels")).await?;
    label_rows(&body, auth_token().is_some())
}

fn publisher_matches(row: &Value, target: &str) -> bool {
    let mut names: Vec<String> = non_empty(&row["name"]).into_iter().collect();
    for value in row["altNames"].as_array().into_iter().flatten() {
        if let Some(name) = value
            .as_str()
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .map(str::to_owned)
            .or_else(|| non_empty(&value["name"]))
        {
            names.push(name);
        }
    }
    names
        .iter()
        .any(|candidate| same_person_name(candidate, target))
}

fn publisher_id_from_body(body: &Value, name: &str) -> Option<String> {
    let rows = body.as_array()?;
    let target = normalized_person_name(name);
    let row = rows
        .iter()
        .find(|row| publisher_matches(row, &target))
        .or_else(|| (rows.len() == 1).then(|| &rows[0]))?;
    row["id"]
        .as_str()
        .filter(|id| valid_dex_id(id))
        .map(str::to_owned)
}

async fn resolve_publisher_id(
    client: &SourceClient,
    person: &MangaPersonSearch,
) -> Result<Option<String>, SourceError> {
    if let Some(key) = person.key.as_deref().filter(|key| {
        person
            .source
            .is_none_or(|source| source == MangaSource::AsuraScansMy)
            && valid_dex_id(key)
    }) {
        return Ok(Some(key.to_owned()));
    }
    let body = api_json(
        client,
        api_request(client, "/publishers").query(&[("search", person.name.as_str())]),
    )
    .await?;
    Ok(publisher_id_from_body(&body, &person.name))
}

fn publisher_books_request(
    client: &SourceClient,
    publisher_id: &str,
    page: u32,
    size: u32,
) -> reqwest::RequestBuilder {
    api_request(client, "/books").query(&[
        ("page", (page.saturating_sub(1)).to_string()),
        ("size", size.to_string()),
        ("sort", "viewsCount,desc".to_owned()),
        ("publisherId", publisher_id.to_owned()),
    ])
}

pub(in crate::manga) async fn person_search(
    person: &MangaPersonSearch,
    page: u32,
    page_size: u32,
    nsfw: bool,
    allow_rx: bool,
    proxy: Option<&str>,
) -> Result<MangaSearchPage, SourceError> {
    let client = client(proxy)?;
    let Some(publisher_id) = resolve_publisher_id(&client, person).await? else {
        return Ok(empty_page());
    };
    let size = page_size.clamp(1, 60);
    let request = publisher_books_request(&client, &publisher_id, page, size);
    books_page(&client, request, page, size, nsfw, allow_rx).await
}

fn number_text(value: &Value) -> Option<String> {
    match value {
        Value::Number(number) => number.as_i64().map(|value| value.to_string()).or_else(|| {
            number
                .as_f64()
                .filter(|value| value.is_finite())
                .map(|value| {
                    let mut text = format!("{value}");
                    if text.contains('.') {
                        while text.ends_with('0') {
                            text.pop();
                        }
                        if text.ends_with('.') {
                            text.pop();
                        }
                    }
                    text
                })
        }),
        Value::String(text) => {
            let trimmed = text.trim();
            (!trimmed.is_empty() && trimmed.len() <= 24).then(|| trimmed.to_owned())
        }
        _ => None,
    }
}

fn days_from_civil(year: i64, month: u32, day: u32) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = if year >= 0 { year } else { year - 399 } / 400;
    let year_of_era = year - era * 400;
    let month = i64::from(month);
    let day_of_year = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + i64::from(day) - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    era * 146_097 + day_of_era - 719_468
}

fn future_lock(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.starts_with("1970-01-01") {
        return false;
    }
    let date = trimmed.get(..10).unwrap_or(trimmed);
    let mut parts = date.split('-');
    let (Some(year), Some(month), Some(day)) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    let (Ok(year), Ok(month), Ok(day)) = (
        year.parse::<i64>(),
        month.parse::<u32>(),
        day.parse::<u32>(),
    ) else {
        return false;
    };
    if !(2000..=9999).contains(&year) || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return false;
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |duration| {
            i64::try_from(duration.as_secs()).unwrap_or(i64::MAX)
        });
    days_from_civil(year, month, day) * 86_400 > now + 86_400
}

fn chapters_from_state(state: &Value) -> Result<Vec<MangaChapter>, SourceError> {
    let store = state.get(NANOSTORES_KEY).unwrap_or(state);
    let rows = store["current-book-chapters"]
        .as_array()
        .ok_or(SourceError::Parse)?;
    let mut seen = HashSet::new();
    let mut chapters = Vec::new();
    for row in rows {
        let Some(id) = row["id"].as_str().filter(|id| valid_chapter_id(id)) else {
            continue;
        };
        if !seen.insert(id.to_owned()) {
            continue;
        }
        let Some(number) = number_text(&row["number"]) else {
            continue;
        };
        let volume = number_text(&row["volume"]).filter(|volume| volume != "0");
        let title = non_empty(&row["title"]).or_else(|| non_empty(&row["name"]));
        let expired_at = non_empty(&row["expiredAt"]);
        let locked = expired_at.as_deref().is_some_and(future_lock);
        chapters.push(MangaChapter {
            id: id.to_owned(),
            number: number.clone(),
            key: chapter_key(&number),
            volume,
            title,
            language: "en".to_owned(),
            group: None,
            locked,
            lock_reason: locked.then(|| "closed".to_owned()),
            available_at: locked.then_some(expired_at).flatten(),
            branch: None,
        });
    }
    chapters.sort_by(|left, right| {
        let left_number = left.number.parse::<f64>().unwrap_or(f64::MIN);
        let right_number = right.number.parse::<f64>().unwrap_or(f64::MIN);
        right_number
            .total_cmp(&left_number)
            .then_with(|| right.id.cmp(&left.id))
    });
    Ok(chapters)
}

fn devalue_ref(items: &[Value], value: &Value, depth: usize) -> Option<Value> {
    if depth > 96 {
        return None;
    }
    match value {
        Value::Number(number) => {
            let Some(index) = number.as_i64() else {
                return Some(value.clone());
            };
            if index < 0 {
                return Some(Value::Null);
            }
            devalue_resolve(items, usize::try_from(index).ok()?, depth)
        }
        other => Some(other.clone()),
    }
}

fn devalue_resolve(items: &[Value], index: usize, depth: usize) -> Option<Value> {
    if depth > 96 {
        return None;
    }
    let value = items.get(index)?;
    match value {
        Value::Array(rows) => {
            if let Some(tag) = rows.first().and_then(Value::as_str) {
                match tag {
                    "Map" => {
                        let mut map = serde_json::Map::new();
                        let mut position = 1;
                        while position + 1 < rows.len() {
                            let key = devalue_ref(items, &rows[position], depth + 1)?;
                            let key = match key {
                                Value::String(key) => key,
                                other => other.to_string(),
                            };
                            let value = devalue_ref(items, &rows[position + 1], depth + 1)?;
                            map.insert(key, value);
                            position += 2;
                        }
                        return Some(Value::Object(map));
                    }
                    "URL" | "Date" | "BigInt" | "RegExp" => {
                        return rows
                            .get(1)
                            .and_then(|row| devalue_ref(items, row, depth + 1));
                    }
                    "Set" => {
                        let mut output = Vec::new();
                        for row in &rows[1..] {
                            output.push(devalue_ref(items, row, depth + 1)?);
                        }
                        return Some(Value::Array(output));
                    }
                    _ => {}
                }
            }
            let mut output = Vec::new();
            for row in rows {
                output.push(devalue_ref(items, row, depth + 1)?);
            }
            Some(Value::Array(output))
        }
        Value::Object(object) => {
            let mut map = serde_json::Map::new();
            for (key, row) in object {
                map.insert(key.clone(), devalue_ref(items, row, depth + 1)?);
            }
            Some(Value::Object(map))
        }
        other => Some(other.clone()),
    }
}

fn devalue_state(html: &str) -> Option<Value> {
    let start = html.find(ASTRO_STATE_ID)?;
    let after_marker = &html[start + ASTRO_STATE_ID.len()..];
    let open = after_marker.find('>')?;
    let after_open = &after_marker[open + 1..];
    let end = after_open.find("</script>")?;
    let data: Value = serde_json::from_str(after_open[..end].trim()).ok()?;
    let items = data.as_array()?;
    devalue_resolve(items, 0, 0)
}

fn people(book: &Value, kind: &str) -> (Vec<String>, Vec<String>) {
    let mut rows = Vec::new();
    let mut keys = Vec::new();
    for relation in book["relations"].as_array().into_iter().flatten() {
        if !relation["type"]
            .as_str()
            .is_some_and(|value| value.eq_ignore_ascii_case(kind))
        {
            continue;
        }
        let publisher = &relation["publisher"];
        let Some(name) = non_empty(&publisher["name"]) else {
            continue;
        };
        if rows.contains(&name) {
            continue;
        }
        rows.push(name);
        keys.push(
            publisher["id"]
                .as_str()
                .filter(|id| valid_dex_id(id))
                .unwrap_or_default()
                .to_owned(),
        );
    }
    (rows, keys)
}

fn details_chapters(html: &str) -> Result<Vec<MangaChapter>, SourceError> {
    let state = devalue_state(html).ok_or(SourceError::Parse)?;
    chapters_from_state(&state)
}

pub(in crate::manga) async fn details(
    id: &str,
    nsfw: bool,
    proxy: Option<&str>,
) -> Result<MangaDetails, SourceError> {
    if !valid_slug(id) {
        return Err(SourceError::Unsupported);
    }
    let client = client(proxy)?;
    let book = api_json(&client, api_request(&client, &format!("/books/{id}"))).await?;
    let mut title = book_hit(&book, true, true).ok_or(SourceError::Parse)?;
    title.id = id.to_owned();
    title.suggestive = !nsfw
        && matches!(
            title.rating.as_str(),
            "suggestive" | "pornographic" | "erotica"
        );
    let mut page_request = with_web_headers(client.client.get(format!("{SITE}/content/{id}")));
    if let Some(cookie) = cookie_header() {
        page_request = page_request.header(header::COOKIE, cookie);
    }
    let html = client.text(page_request).await?;
    let chapters = details_chapters(&html)?;
    if title.chapters.is_none() {
        title.chapters = u32::try_from(chapters.len())
            .ok()
            .filter(|count| *count > 0);
    }
    let (authors, author_keys) = people(&book, "AUTHOR");
    let (artists, artist_keys) = people(&book, "ARTIST");
    Ok(MangaDetails {
        title,
        description: non_empty(&book["description"]),
        authors,
        artists,
        author_keys,
        artist_keys,
        genres: book["labels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|label| non_empty(&label["name"]))
            .collect(),
        publication_status: map_status(book["status"].as_str()),
        notification: None,
        release: book["year"]
            .as_u64()
            .filter(|year| *year > 0)
            .map(|year| year.to_string()),
        chapters,
    })
}

fn allowed_page_url(value: &str) -> Option<Url> {
    let url = Url::parse(value).ok()?;
    let host = url.host_str()?;
    let allowed = host == "asurascans.my" || host.ends_with(".asurascans.my");
    (url.scheme() == "https"
        && allowed
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

/// The static host serves chapter images only through the same resized preset
/// the site reader uses; the raw object path answers 404.
const PAGE_IMAGE_QUERY: &str = "width=700&type=jpeg&quality=75";

fn page_image_url(mut url: Url) -> Url {
    url.set_query(Some(PAGE_IMAGE_QUERY));
    url
}

fn pages_from_body(body: &Value) -> Result<Vec<Url>, SourceError> {
    let rows = body["pages"].as_array().ok_or(SourceError::Parse)?;
    let pages: Vec<Url> = rows
        .iter()
        .filter_map(|row| {
            let value = row
                .as_str()
                .or_else(|| row["image"].as_str())
                .or_else(|| row["url"].as_str())?;
            allowed_page_url(value).map(page_image_url)
        })
        .collect();
    if pages.is_empty() {
        return Err(SourceError::Parse);
    }
    Ok(pages)
}

pub(in crate::manga) async fn pages(
    manga_id: &str,
    chapter_id: &str,
    proxy: Option<&str>,
) -> Result<Vec<Url>, SourceError> {
    if !valid_slug(manga_id) || !valid_chapter_id(chapter_id) {
        return Err(SourceError::Unsupported);
    }
    let session = crate::auth::load_asurascansmy_session().ok_or(SourceError::AuthRequired)?;
    let token = session.token.trim();
    if token.is_empty() {
        return Err(SourceError::AuthRequired);
    }
    let client = client(proxy)?;
    let request = api_request_anonymous(&client, &format!("/chapters/{chapter_id}"))
        .header(header::AUTHORIZATION, format!("Bearer {token}"));
    let response = client.send(request).await?;
    let bytes = read_body(response).await?;
    let body: Value = serde_json::from_slice(&bytes).map_err(|_| SourceError::Parse)?;
    pages_from_body(&body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manga::{MangaLibDomain, MangaPersonRole};

    fn book_fixture() -> Value {
        serde_json::json!({
            "id": "7bf7c720-78c7-4e78-b3ca-40c70f8af921",
            "slug": "overgeared",
            "poster": "https://static.asurascans.my/book/7bf7c720-78c7-4e78-b3ca-40c70f8af921/cover/e96de8b4-9889-42c8-acf8-d0dcd228a9bf.webp",
            "status": "ONGOING",
            "contentStatus": "SAFE",
            "name": { "en": "Overgeared", "ru": "Overgeared", "original": "Overgeared" },
            "altNames": ["Over Gear", { "name": "Овергир" }],
            "description": "A VR game legend.",
            "country": "KOREA",
            "year": 2025,
            "chaptersCount": 354,
            "labels": [ { "name": "Action" }, { "name": "Fantasy" } ],
            "relations": [
                {
                    "type": "AUTHOR",
                    "publisher": {
                        "id": "38b84089-55a7-4406-9a4a-f4d4b0b528e6",
                        "name": "Team Argo {Redice Studio}"
                    }
                },
                {
                    "type": "ARTIST",
                    "publisher": {
                        "id": "38b84089-55a7-4406-9a4a-f4d4b0b529e6",
                        "name": "Team Argo {Redice Studio}"
                    }
                }
            ]
        })
    }

    fn state_fixture() -> Value {
        serde_json::json!([
            ["Map", 1, 2],
            "@inox-tools/request-nanostores",
            ["Map", 3, 4],
            "current-book-chapters",
            [5, 14],
            {
                "id": 6,
                "number": 7,
                "volume": 8,
                "title": 9,
                "name": 10,
                "expiredAt": 11,
                "branchId": 12
            },
            "045de416-50eb-4a1d-936d-516a88f74b4e",
            12,
            3,
            "Chapter title",
            null,
            "1970-01-01T00:00:00Z",
            "8799cd6b-2d28-4eb5-a50c-1820cba0c4b6",
            true,
            {
                "id": 15,
                "number": 16,
                "volume": 10,
                "title": 10,
                "name": 10,
                "expiredAt": 17,
                "branchId": 12
            },
            "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
            1,
            "2999-01-01T00:00:00Z"
        ])
    }

    fn html_with_state(state: Value) -> String {
        format!(
            "<html><body><script id=\"it-astro-state\" type=\"application/json+devalue\">{state}</script></body></html>"
        )
    }

    #[test]
    fn devalue_decodes_maps_references_and_negative_values() {
        let state = devalue_state(&html_with_state(state_fixture())).expect("state");
        let chapters = chapters_from_state(&state).expect("chapters");
        assert_eq!(chapters.len(), 2);
        assert_eq!(chapters[0].number, "12");
        assert_eq!(chapters[0].title.as_deref(), Some("Chapter title"));
        assert!(!chapters[0].locked);
        let second = chapters
            .iter()
            .find(|row| row.number == "1")
            .expect("chapter 1");
        assert!(second.locked);
        assert_eq!(second.lock_reason.as_deref(), Some("closed"));
        assert_eq!(second.available_at.as_deref(), Some("2999-01-01T00:00:00Z"));
    }

    #[test]
    fn book_hit_maps_status_aliases_cover_and_rating() {
        let row = book_fixture();
        let hit = book_hit(&row, false, false).expect("hit");
        assert_eq!(hit.id, "overgeared");
        assert_eq!(hit.title, "Overgeared");
        assert_eq!(hit.status.as_deref(), Some("ongoing"));
        assert_eq!(hit.chapters, Some(354));
        assert_eq!(hit.rating, "safe");
        assert_eq!(hit.aliases.first().map(String::as_str), Some("Over Gear"));
        assert!(hit.aliases.contains(&"Овергир".to_owned()));
        assert_eq!(
            hit.cover.as_deref(),
            Some("https://static.asurascans.my/book/7bf7c720-78c7-4e78-b3ca-40c70f8af921/cover/e96de8b4-9889-42c8-acf8-d0dcd228a9bf.webp")
        );

        let mut adult = book_fixture();
        adult["contentStatus"] = Value::String("PORNOGRAPHIC".to_owned());
        assert!(book_hit(&adult, false, false).is_none());
        assert!(book_hit(&adult, false, true).is_none());
        assert!(book_hit(&adult, true, false).is_none());
        let shown = book_hit(&adult, true, true).expect("adult hit");
        assert_eq!(shown.rating, "pornographic");
        assert!(!shown.suggestive);

        let mut unsafe_row = book_fixture();
        unsafe_row["contentStatus"] = Value::String("UNSAFE".to_owned());
        let suggestive = book_hit(&unsafe_row, false, false).expect("suggestive hit");
        assert_eq!(suggestive.rating, "suggestive");
        assert!(suggestive.suggestive);
    }

    #[test]
    fn details_fixture_reads_people_keys_genres_and_chapters() {
        let book = book_fixture();
        let (authors, author_keys) = people(&book, "AUTHOR");
        let (artists, artist_keys) = people(&book, "ARTIST");
        assert_eq!(authors, vec!["Team Argo {Redice Studio}"]);
        assert_eq!(artists, vec!["Team Argo {Redice Studio}"]);
        assert_eq!(author_keys, vec!["38b84089-55a7-4406-9a4a-f4d4b0b528e6"]);
        assert_eq!(artist_keys, vec!["38b84089-55a7-4406-9a4a-f4d4b0b529e6"]);

        let mut missing_id = book_fixture();
        missing_id["relations"][0]["publisher"]
            .as_object_mut()
            .expect("publisher")
            .remove("id");
        let (names, keys) = people(&missing_id, "AUTHOR");
        assert_eq!(names, vec!["Team Argo {Redice Studio}"]);
        assert_eq!(keys, vec![""], "keys must stay aligned with names");

        let html = html_with_state(state_fixture());
        let chapters = details_chapters(&html).expect("chapters");
        assert_eq!(chapters.len(), 2);
        assert_eq!(chapters[0].key, "12");
        assert!(state_fixture().get(NANOSTORES_KEY).is_none());
    }

    #[test]
    fn label_rows_skip_hidden_labels_for_guests_and_validate_slugs() {
        let body = serde_json::json!([
            { "slug": "action", "name": "Action", "hideForUnauthorized": false },
            { "slug": "secret", "name": "Secret", "hideForUnauthorized": true },
            { "slug": "bad slug", "name": "Bad", "hideForUnauthorized": false }
        ]);
        assert_eq!(
            label_rows(&body, false).expect("guest labels"),
            vec![("action".to_owned(), "Action".to_owned())]
        );
        assert_eq!(label_rows(&body, true).expect("user labels").len(), 2);
    }

    #[test]
    fn publisher_lookup_matches_normalized_names_and_alt_names() {
        let body = serde_json::json!([
            { "id": "3cac388a-1009-427a-999b-3f1a2712b754", "name": "Other", "altNames": [] },
            {
                "id": "38b84089-55a7-4406-9a4a-f4d4b0b528e6",
                "name": "Studio Name",
                "altNames": ["Team Argo {Redice Studio}"]
            }
        ]);
        assert_eq!(
            publisher_id_from_body(&body, "Team Argo {Redice Studio}").as_deref(),
            Some("38b84089-55a7-4406-9a4a-f4d4b0b528e6")
        );
        assert_eq!(publisher_id_from_body(&body, "Unknown Author"), None);
        assert_eq!(
            publisher_id_from_body(
                &serde_json::json!([{ "id": "bad", "name": "Solo" }]),
                "Solo"
            ),
            None
        );
    }

    #[test]
    fn pages_from_body_keeps_https_asurascans_hosts_only() {
        let body = serde_json::json!({
            "pages": [
                { "image": "https://static.asurascans.my/chapters/1.webp?width=900&type=webp" },
                { "image": "https://cdn.asurascans.my/chapters/2.webp" },
                { "image": "https://evil.example/3.webp" },
                { "image": "http://static.asurascans.my/4.webp" }
            ]
        });
        let pages = pages_from_body(&body).expect("pages");
        assert_eq!(pages.len(), 2);
        assert_eq!(
            pages[0].as_str(),
            "https://static.asurascans.my/chapters/1.webp?width=700&type=jpeg&quality=75"
        );
        assert_eq!(
            pages[1].as_str(),
            "https://cdn.asurascans.my/chapters/2.webp?width=700&type=jpeg&quality=75"
        );
        assert!(pages_from_body(&serde_json::json!({ "pages": [] })).is_err());
    }

    #[test]
    fn chapter_order_sorts_numerically_descending() {
        let state = serde_json::json!({
            "@inox-tools/request-nanostores": {
                "current-book-chapters": [
                    { "id": "11111111-1111-1111-1111-111111111111", "number": 2 },
                    { "id": "22222222-2222-2222-2222-222222222222", "number": 10 },
                    { "id": "33333333-3333-3333-3333-333333333333", "number": 1.5 },
                    { "id": "22222222-2222-2222-2222-222222222222", "number": 10 }
                ]
            }
        });
        let chapters = chapters_from_state(&state).expect("chapters");
        let numbers: Vec<_> = chapters.iter().map(|row| row.number.as_str()).collect();
        assert_eq!(numbers, vec!["10", "2", "1.5"]);
    }

    #[test]
    fn future_lock_ignores_the_never_expiring_marker_and_past_dates() {
        assert!(!future_lock("1970-01-01T00:00:00Z"));
        assert!(!future_lock("2020-01-01T00:00:00Z"));
        assert!(future_lock("2999-01-01T00:00:00Z"));
    }

    #[tokio::test]
    #[ignore = "live AsuraScans (my) authenticated labels, person search and reading"]
    async fn live_authenticated_person_and_reading() {
        let service = std::env::var("ASURASCANSMY_TEST_KEYRING_SERVICE")
            .ok()
            .or_else(|| {
                ["iluhaAnime.iluhaAnime", "iluhaAnime"]
                    .into_iter()
                    .find(|service| {
                        keyring::Entry::new(service, "asurascansmy.session")
                            .ok()
                            .and_then(|entry| entry.get_secret().ok())
                            .is_some()
                    })
                    .map(str::to_owned)
            })
            .expect("stored AsuraScans (my) session");
        crate::auth::set_keyring_service_for_tests(&service);
        assert!(crate::auth::load_asurascansmy_session().is_some());

        let client = client(None).expect("AsuraScans (my) client");
        let labels = labels(&client).await.expect("labels");
        assert!(labels.len() > 50, "expected the full label list");

        let details = details("overgeared", false, None).await.expect("details");
        let author = "Team Argo {Redice Studio}";
        let index = details
            .authors
            .iter()
            .position(|name| name == author)
            .expect("author");
        let key = details.author_keys[index].clone();
        assert!(valid_dex_id(&key), "author key must be a publisher UUID");

        let chapter = details
            .chapters
            .iter()
            .find(|chapter| !chapter.locked)
            .expect("unlocked chapter");
        let urls = pages("overgeared", &chapter.id, None)
            .await
            .expect("authenticated pages");
        assert_ne!(urls.len(), 0);
        assert!(urls.iter().all(|url| url
            .host_str()
            .is_some_and(|host| host.ends_with(".asurascans.my"))));
        assert!(urls[0]
            .query()
            .is_some_and(|query| query.contains("width=700")));
        let image = crate::manga::reader::download_image(
            MangaSource::AsuraScansMy,
            None,
            MangaLibDomain::default(),
            urls[0].clone(),
            None,
        )
        .await
        .expect("first page image");
        assert_ne!(image.len(), 0);

        for key in [Some(key), None] {
            let person = MangaPersonSearch {
                name: author.to_owned(),
                role: MangaPersonRole::Author,
                key,
                source: Some(MangaSource::AsuraScansMy),
            };
            let found = person_search(&person, 1, 10, false, false, None)
                .await
                .expect("person search");
            assert!(
                found.items.iter().any(|hit| hit.id == "overgeared"),
                "publisher search should include Overgeared"
            );
        }
    }

    #[tokio::test]
    #[ignore = "live AsuraScans (my) anonymous search and details"]
    async fn live_search_and_details() {
        let page = search("Overgeared", 1, 10, false, false, None)
            .await
            .expect("search");
        assert!(page.items.iter().any(|hit| hit.id == "overgeared"));
        let details = details("overgeared", false, None).await.expect("details");
        assert!(details.chapters.len() > 300);
        assert!(details
            .authors
            .iter()
            .any(|author| author == "Team Argo {Redice Studio}"));
    }
}
