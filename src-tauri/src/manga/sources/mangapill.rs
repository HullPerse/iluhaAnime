use super::public_sources::request;
use super::{OnceLock, Arc, SourceClient, SourceError, source_client, Duration, allowed_cover, MangaSearchHit, ExternalIds, MangaSearchPage, MangaSource, MangaDetails, MangaChapter, chapter_key};

use crate::manga::catalog::MangaCatalogFilters;
use reqwest::Url;
use scraper::{ElementRef, Html, Selector};
use std::collections::HashSet;

pub(in crate::manga) const SITE: &str = "https://mangapill.com";
pub(in crate::manga) const SEARCH: &str = "https://mangapill.com/search";
pub(in crate::manga) const CDN: &str = "cdn.readdetectiveconan.com";
const HOST: &str = "mangapill.com";
const MAX_ID_LEN: usize = 10;

static MANGAPILL_CLIENT: OnceLock<Result<Arc<SourceClient>, SourceError>> = OnceLock::new();

pub(in crate::manga) fn client(proxy: Option<&str>) -> Result<Arc<SourceClient>, SourceError> {
    source_client(
        &MANGAPILL_CLIENT,
        "mangapill",
        Duration::from_secs(1),
        proxy,
    )
}

pub(in crate::manga) const fn referer() -> &'static str {
    "https://mangapill.com/"
}

/// `MangaPill` ids are the numeric part of `/manga/<id>/<slug>`. The slug is not
/// stored: every canonical URL is found through the site's own redirect.
pub(in crate::manga) fn valid_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_ID_LEN
        && value.bytes().all(|byte| byte.is_ascii_digit())
}

fn valid_chapter_id(value: &str) -> bool {
    value.len() <= 12 && value.bytes().all(|byte| byte.is_ascii_digit())
}

fn chapter_number(value: &str) -> bool {
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    value.len() <= 24
        && value
            .split_once('.')
            .map_or_else(|| digits(value), |(a, b)| digits(a) && digits(b))
}

fn title_url(id: &str) -> String {
    format!("{SITE}/manga/{id}")
}

fn chapter_url(manga_id: &str, chapter_id: &str) -> String {
    format!("{SITE}/chapters/{manga_id}-{chapter_id}")
}

fn picture(value: &str) -> Option<String> {
    allowed_cover(value, CDN)
}

fn text_of(node: ElementRef<'_>) -> String {
    node.text().collect::<String>().trim().to_owned()
}

fn content_selector() -> Option<Selector> {
    Selector::parse("div.font-black").ok()
}

/// The result tile holds the cover, the title link and the badges. Start from
/// the title anchor and climb until the cover or a badge appears.
fn tile(anchor: ElementRef<'_>) -> Option<ElementRef<'_>> {
    let cover = Selector::parse("img[data-src], img[src]").ok()?;
    let mut fallback = None;
    let mut current = anchor.parent().and_then(ElementRef::wrap)?;
    for _ in 0..3 {
        if current.select(&cover).next().is_some() {
            return Some(current);
        }
        fallback = fallback.or(Some(current));
        current = current.parent().and_then(ElementRef::wrap)?;
    }
    fallback
}

fn badge(tile: ElementRef<'_>, class: &str) -> Option<String> {
    let selector = Selector::parse(&format!("div.{class}")).ok()?;
    let text = text_of(tile.select(&selector).next()?);
    (!text.is_empty()).then_some(text)
}

fn manga_hit(anchor: ElementRef<'_>, id: &str) -> Option<MangaSearchHit> {
    let card = tile(anchor)?;
    let title = anchor
        .select(&content_selector()?)
        .next()
        .map(text_of)
        .filter(|title| !title.is_empty())
        .or_else(|| {
            let text = text_of(anchor);
            (!text.is_empty()).then_some(text)
        })?;
    let aliases = anchor
        .select(&Selector::parse("div.text-secondary").ok()?)
        .next()
        .map(text_of)
        .filter(|alias| !alias.is_empty() && alias != &title)
        .into_iter()
        .collect();
    let cover = card
        .select(&Selector::parse("img[data-src], img[src]").ok()?)
        .find_map(|image| {
            ["data-src", "src"]
                .iter()
                .find_map(|attribute| image.value().attr(attribute))
                .filter(|url| !url.trim().is_empty())
                .and_then(picture)
        });
    Some(MangaSearchHit {
        id: id.to_owned(),
        title,
        cover,
        status: badge(card, "bg-green-500"),
        chapters: None,
        suggestive: false,
        rating: "safe".to_owned(),
        aliases,
        external_ids: ExternalIds::default(),
        web_url: None,
    })
}

fn has_next_page(document: &Html, page: u32) -> bool {
    let Ok(links) = Selector::parse("a[href*='page=']") else {
        return false;
    };
    document.select(&links).any(|link| {
        link.value().attr("href").is_some_and(|href| {
            href.split(['&', '?'])
                .any(|part| part == format!("page={}", page + 1))
        })
    })
}

fn search_page(html: &str, page: u32) -> Result<MangaSearchPage, SourceError> {
    let document = Html::parse_document(html);
    let links = Selector::parse("a[href^='/manga/']").map_err(|_| SourceError::Parse)?;
    let mut seen = HashSet::new();
    let items = document
        .select(&links)
        .filter_map(|link| {
            let href = link.value().attr("href")?;
            let rest = href.strip_prefix("/manga/")?;
            let id = rest.split('/').next()?;
            if !valid_id(id) {
                return None;
            }
            let hit = manga_hit(link, id)?;
            if !seen.insert(id.to_owned()) {
                return None;
            }
            Some(hit)
        })
        .collect();
    Ok(MangaSearchPage {
        items,
        has_next: has_next_page(&document, page),
    })
}

pub(in crate::manga) async fn search(
    query: &str,
    page: u32,
    proxy: Option<&str>,
) -> Result<MangaSearchPage, SourceError> {
    let client = client(proxy)?;
    let mut request = request(&client, MangaSource::MangaPill, SEARCH);
    if !query.is_empty() {
        request = request.query(&[("q", query)]);
    }
    let html = client.text(request.query(&[("page", page)])).await?;
    search_page(&html, page)
}

fn field(document: &Html, label: &str) -> Option<String> {
    let labels = Selector::parse("label.text-secondary").ok()?;
    let values = Selector::parse("div").ok()?;
    for node in document.select(&labels) {
        if !text_of(node).eq_ignore_ascii_case(label) {
            continue;
        }
        let block = node.parent().and_then(ElementRef::wrap)?;
        for value in block.select(&values) {
            let text = text_of(value);
            if !text.is_empty() && !text.eq_ignore_ascii_case(label) {
                return Some(text);
            }
        }
    }
    None
}

fn details_page(html: &str, id: &str) -> Result<MangaDetails, SourceError> {
    let document = Html::parse_document(html);
    let title = Selector::parse("h1")
        .ok()
        .and_then(|selector| document.select(&selector).next())
        .map(text_of)
        .filter(|title| !title.is_empty())
        .ok_or(SourceError::Parse)?;
    let cover = Selector::parse("meta[property='og:image']")
        .ok()
        .and_then(|selector| document.select(&selector).next())
        .and_then(|meta| meta.value().attr("content"))
        .and_then(picture);
    let description = Selector::parse("p.text-sm.text--secondary")
        .ok()
        .and_then(|selector| document.select(&selector).next())
        .map(text_of)
        .filter(|text| !text.is_empty());
    let genres = Selector::parse("a[href^='/search?genre=']")
        .ok()
        .into_iter()
        .flat_map(|selector| document.select(&selector).map(text_of).collect::<Vec<_>>())
        .filter(|genre| !genre.is_empty())
        .collect();
    let chapter_links = Selector::parse("a[href^='/chapters/']").map_err(|_| SourceError::Parse)?;
    let mut seen = HashSet::new();
    let mut chapters: Vec<MangaChapter> = document
        .select(&chapter_links)
        .filter_map(|link| chapter_from_href(link.value().attr("href")?, id))
        .filter(|row| seen.insert(row.id.clone()))
        .collect();
    chapters.sort_by(|a, b| {
        b.number
            .parse::<f64>()
            .unwrap_or_default()
            .total_cmp(&a.number.parse::<f64>().unwrap_or_default())
    });
    Ok(MangaDetails {
        title: MangaSearchHit {
            id: id.to_owned(),
            title,
            cover,
            status: None,
            chapters: Some(u32::try_from(chapters.len()).unwrap_or_default())
                .filter(|count| *count > 0),
            suggestive: false,
            rating: "safe".to_owned(),
            aliases: Vec::new(),
            external_ids: ExternalIds::default(),
            web_url: None,
        },
        description,
        authors: Vec::new(),
        artists: Vec::new(),
        author_keys: Vec::new(),
        artist_keys: Vec::new(),
        genres,
        publication_status: field(&document, "Status"),
        notification: None,
        release: field(&document, "Year"),
        chapters,
    })
}

fn chapter_from_href(href: &str, manga_id: &str) -> Option<MangaChapter> {
    let rest = href.strip_prefix("/chapters/")?;
    let (ids, slug) = rest.split_once('/')?;
    let (manga, chapter) = ids.split_once('-')?;
    if manga != manga_id || !valid_chapter_id(chapter) {
        return None;
    }
    let number = slug.rsplit_once("-chapter-")?.1;
    if !chapter_number(number) {
        return None;
    }
    Some(MangaChapter {
        id: chapter.to_owned(),
        number: number.to_owned(),
        key: chapter_key(number),
        volume: None,
        title: None,
        language: "en".to_owned(),
        group: None,
        locked: false,
        lock_reason: None,
        available_at: None,
        branch: None,
    })
}

pub(in crate::manga) async fn details(
    id: &str,
    _nsfw: bool,
    proxy: Option<&str>,
) -> Result<MangaDetails, SourceError> {
    if !valid_id(id) {
        return Err(SourceError::Unsupported);
    }
    let client = client(proxy)?;
    let html = client
        .text_following(
            request(&client, MangaSource::MangaPill, title_url(id)),
            HOST,
        )
        .await?;
    details_page(&html, id)
}

fn pages_page(html: &str) -> Result<Vec<Url>, SourceError> {
    let images = Selector::parse("img.js-page").map_err(|_| SourceError::Parse)?;
    let pages: Vec<Url> = Html::parse_document(html)
        .select(&images)
        .filter_map(|image| {
            ["data-src", "src"]
                .iter()
                .find_map(|attribute| image.value().attr(attribute))
                .and_then(picture)
                .and_then(|url| Url::parse(&url).ok())
        })
        .collect();
    if pages.is_empty() {
        return Err(SourceError::NotFound);
    }
    Ok(pages)
}

pub(in crate::manga) async fn pages(
    manga_id: &str,
    chapter_id: &str,
    proxy: Option<&str>,
) -> Result<Vec<Url>, SourceError> {
    if !valid_id(manga_id) || !valid_chapter_id(chapter_id) {
        return Err(SourceError::Unsupported);
    }
    let client = client(proxy)?;
    let html = client
        .text_following(
            request(
                &client,
                MangaSource::MangaPill,
                chapter_url(manga_id, chapter_id),
            ),
            HOST,
        )
        .await?;
    pages_page(&html)
}

#[derive(Default)]
pub(in crate::manga) struct FilterMeta {
    pub(in crate::manga) types: Vec<(String, String)>,
    pub(in crate::manga) statuses: Vec<(String, String)>,
    pub(in crate::manga) genres: Vec<(String, String)>,
}

fn options(html: &Html, selector: &Selector, attribute: &str) -> Vec<(String, String)> {
    html.select(selector)
        .filter_map(|node| {
            let id = node.value().attr(attribute)?.trim();
            if id.is_empty() {
                return None;
            }
            let label = text_of(node);
            let label = if label.is_empty() { id } else { &label };
            Some((id.to_owned(), label.to_owned()))
        })
        .collect()
}

/// Genres are names, not ids, and some contain spaces. The filter contract
/// accepts only `[A-Za-z0-9_-]`, so spaces become underscores here and switch
/// back when the request is built.
pub(in crate::manga) fn genre_id(label: &str) -> String {
    label.replace(' ', "_")
}

pub(in crate::manga) fn genre_label(id: &str) -> String {
    id.replace('_', " ")
}

pub(in crate::manga) fn parse_filter_meta(html: &str) -> FilterMeta {
    let document = Html::parse_document(html);
    let (Ok(type_select), Ok(status_select), Ok(genre_input)) = (
        Selector::parse("select[name='type'] option[value]"),
        Selector::parse("select[name='status'] option[value]"),
        Selector::parse("input[name='genre'][value]"),
    ) else {
        return FilterMeta::default();
    };
    FilterMeta {
        types: options(&document, &type_select, "value"),
        statuses: options(&document, &status_select, "value"),
        genres: options(&document, &genre_input, "value")
            .into_iter()
            .map(|(value, label)| (genre_id(&value), label))
            .collect(),
    }
}

pub(in crate::manga) async fn filter_meta(proxy: Option<&str>) -> Result<FilterMeta, SourceError> {
    let client = client(proxy)?;
    let html = client
        .text(request(&client, MangaSource::MangaPill, SEARCH))
        .await?;
    Ok(parse_filter_meta(&html))
}

fn catalog_request(
    client: &SourceClient,
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
) -> reqwest::RequestBuilder {
    let mut request = request(client, MangaSource::MangaPill, SEARCH);
    if !query.is_empty() {
        request = request.query(&[("q", query)]);
    }
    if let Some(kind) = filters.types.first() {
        request = request.query(&[("type", kind)]);
    } else if query.is_empty() && filters.statuses.is_empty() && filters.genres.is_empty() {
        // MangaPill's /search returns no results without at least one criterion.
        request = request.query(&[("type", "manga")]);
    }
    if let Some(status) = filters.statuses.first() {
        request = request.query(&[("status", status)]);
    }
    for genre in &filters.genres {
        request = request.query(&[("genre", genre_label(genre))]);
    }
    request.query(&[("page", page)])
}

pub(in crate::manga) async fn catalog(
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
    proxy: Option<&str>,
) -> Result<MangaSearchPage, SourceError> {
    let client = client(proxy)?;
    let request = catalog_request(&client, query, page, filters);
    let html = client.text(request).await?;
    search_page(&html, page)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_defaults_to_manga_only_when_there_are_no_search_criteria() {
        let client = client(None).expect("MangaPill client");
        let blank = catalog_request(&client, "", 2, &MangaCatalogFilters::default())
            .build()
            .expect("blank catalog request");
        assert_eq!(blank.url().query(), Some("type=manga&page=2"));

        let filters = MangaCatalogFilters {
            statuses: vec!["on hiatus".to_owned()],
            ..MangaCatalogFilters::default()
        };
        let filtered = catalog_request(&client, "", 2, &filters)
            .build()
            .expect("filtered catalog request");
        assert_eq!(filtered.url().query(), Some("status=on+hiatus&page=2"));
    }

    #[test]
    fn search_page_reads_tiles_badges_and_next_link() {
        let html = r#"
        <div class="my-3 grid justify-end gap-3 grid-cols-2">
          <div>
            <a href="/manga/6372/solo-glitch-player" class="relative block">
              <figure><img data-src="https://cdn.readdetectiveconan.com/file/mangapill/i/6372.jpeg" alt="Solo Glitch Player"/></figure>
            </a>
            <div class="flex flex-col justify-end">
              <a href="/manga/6372/solo-glitch-player" class="mb-2">
                <div class="mt-3 font-black leading-tight line-clamp-2">Solo Glitch Player</div>
                <div class="line-clamp-2 text-xs text-secondary mt-1">Solo Bug Player</div>
              </a>
              <div class="flex flex-wrap gap-1 mt-1">
                <div class="text-xs leading-5 bg-purple-500 text-black rounded px-1">manga</div>
                <div class="text-xs leading-5 bg-orange-500 text-black rounded px-1">2000</div>
                <div class="text-xs leading-5 bg-green-500 text-black rounded px-1">publishing</div>
              </div>
            </div>
          </div>
        </div>
        <a href="/search?q=&amp;status=&amp;type=manga&amp;page=2">Next</a>
        "#;
        let page = search_page(html, 1).expect("search page");
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].id, "6372");
        assert_eq!(page.items[0].title, "Solo Glitch Player");
        assert_eq!(page.items[0].status.as_deref(), Some("publishing"));
        assert_eq!(page.items[0].aliases, vec!["Solo Bug Player"]);
        assert_eq!(
            page.items[0].cover.as_deref(),
            Some("https://cdn.readdetectiveconan.com/file/mangapill/i/6372.jpeg")
        );
        assert!(page.has_next);
        assert!(!search_page(html, 2).expect("page 2").has_next);
    }

    #[test]
    fn details_page_reads_chapters_status_and_genres() {
        let html = r#"
        <h1 class="font-bold text-lg">Solo Glitch Player</h1>
        <meta property="og:image" content="https://cdn.readdetectiveconan.com/file/mangapill/i/6372.jpeg"/>
        <p class="text-sm text--secondary">Bug abuser reincarnates.</p>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div><label class="text-secondary">Type</label><div>manga</div></div>
          <div><label class="text-secondary">Status</label><div>publishing</div></div>
          <div><label class="text-secondary">Year</label><div>2000</div></div>
        </div>
        <div><label class="text-secondary">Genres</label>
          <a class="text-sm mr-1 text-brand" href="/search?genre=Action">Action</a>
          <a class="text-sm mr-1 text-brand" href="/search?genre=Fantasy">Fantasy</a>
        </div>
        <div class="chapters">
          <a href="/chapters/6372-10186000/solo-glitch-player-chapter-186">186</a>
          <a href="/chapters/6372-10001000/solo-glitch-player-chapter-1">1</a>
          <a href="/chapters/6372-10001000/solo-glitch-player-chapter-1">1 again</a>
          <a href="/chapters/9999-10001000/other-title-chapter-5">other</a>
        </div>
        "#;
        let details = details_page(html, "6372").expect("details");
        assert_eq!(details.title.title, "Solo Glitch Player");
        assert_eq!(details.title.chapters, Some(2));
        assert_eq!(details.publication_status.as_deref(), Some("publishing"));
        assert_eq!(details.release.as_deref(), Some("2000"));
        assert_eq!(details.genres, vec!["Action", "Fantasy"]);
        assert_eq!(
            details.description.as_deref(),
            Some("Bug abuser reincarnates.")
        );
        let numbers: Vec<_> = details
            .chapters
            .iter()
            .map(|row| row.number.as_str())
            .collect();
        assert_eq!(numbers, vec!["186", "1"]);
        assert_eq!(details.chapters[1].id, "10001000");
        assert_eq!(details.chapters[1].key, "1");
    }

    #[test]
    fn pages_page_reads_reader_images_from_the_cdn() {
        let html = r#"
        <img class="js-page" data-src="https://cdn.readdetectiveconan.com/file/mangap/2026/33/6372/1.jpeg" alt="Page 1"/>
        <img class="js-page" data-src="https://cdn.readdetectiveconan.com/file/mangap/2026/33/6372/2.jpeg" alt="Page 2"/>
        <img class="js-page" data-src="https://example.com/3.jpeg" alt="Page 3"/>
        "#;
        let pages = pages_page(html).expect("pages");
        assert_eq!(pages.len(), 2);
        assert_eq!(pages[0].host_str(), Some(CDN));
        assert!(pages_page("<html></html>").is_err());
    }

    #[test]
    fn filter_meta_reads_types_statuses_and_genres() {
        let html = r#"
        <select name="type">
          <option value="">All</option>
          <option value="manga">manga</option>
          <option value="novel">novel</option>
        </select>
        <select name="status">
          <option value="">All</option>
          <option value="publishing">publishing</option>
        </select>
        <input type="checkbox" name="genre" value="Action"/>
        <input type="checkbox" name="genre" value="Gender Bender"/>
        "#;
        let meta = parse_filter_meta(html);
        assert_eq!(
            meta.types,
            vec![
                ("manga".to_owned(), "manga".to_owned()),
                ("novel".to_owned(), "novel".to_owned())
            ]
        );
        assert_eq!(meta.statuses.len(), 1);
        assert_eq!(meta.genres[0], ("Action".to_owned(), "Action".to_owned()));
        assert_eq!(
            meta.genres[1],
            ("Gender_Bender".to_owned(), "Gender Bender".to_owned())
        );
        assert_eq!(genre_label("Gender_Bender"), "Gender Bender");
    }
}
