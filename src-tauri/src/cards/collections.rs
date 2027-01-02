use std::collections::HashMap;

pub const INSUFFICIENT_CHOICE_ROSTER: &str =
    "choice pack roster has fewer than two distinct characters";

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use super::ceilings::{can_retry_smaller_query, max_page_for};
use super::collection::{list_media_collection_items, CollectionItem};
use super::config::CHOICE_PACK_SIZE;
use super::metadata::refresh_metadata;
use super::rarity::score_for;
use super::rng::Rng;
use super::sampling::{pick_distinct, CardNode};
use super::types::{CardKind, CardRarity};
use crate::anilist::auth::optional_token;
use crate::anilist::client::graphql_request;
use crate::app_db::cache::{put_app_cache_async, read_cached_payload_async};
use crate::app_db::cards::LOCAL_USER_ID;
use crate::app_db::db::open_database;
use crate::command_ctx::CommandTrace;
use crate::scrapers::clients::resolve_proxy;

pub const ROSTER_TTL_SECONDS: i64 = 7 * 24 * 60 * 60;
pub const ROSTER_PAGE_SIZE: usize = 25;
pub const ROSTER_INITIAL_PAGES: usize = 3;
const ROSTER_PAGE_NAMESPACE: &str = "cards_roster_page_v2";
const ROSTER_TOTALS_NAMESPACE: &str = "cards_roster_totals_exact_v2";
const ROSTER_FIELDS: &str =
    "pageInfo { hasNextPage total } nodes { id name { full } image { large } favourites }";
static SHELF_REFRESH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionRarityCounts {
    pub junk: i64,
    pub common: i64,
    pub rare: i64,
    pub epic: i64,
    pub legendary: i64,
}

impl CollectionRarityCounts {
    const fn score(&self) -> i64 {
        self.legendary * 5 + self.epic * 4 + self.rare * 3 + self.common * 2 + self.junk
    }

    const fn add(&mut self, rarity: CardRarity) {
        match rarity {
            CardRarity::Junk => self.junk += 1,
            CardRarity::Common => self.common += 1,
            CardRarity::Rare => self.rare += 1,
            CardRarity::Epic => self.epic += 1,
            CardRarity::Legendary => self.legendary += 1,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionShelfItem {
    pub anime_id: i64,
    pub kind: CardKind,
    pub title: String,
    pub cover_url: Option<String>,
    pub owned: i64,
    pub rarity: CollectionRarityCounts,
    pub total_value: i64,
    pub last_obtained_at: i64,
    pub total: Option<i64>,
}

#[derive(Clone)]
struct ShelfRow {
    anime_id: i64,
    collection_kind: CardKind,
    title: String,
    cover_url: Option<String>,
    rarity: CardRarity,
    value: i64,
    copies: i64,
    last_obtained_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RosterCharacter {
    pub entity_id: i64,
    pub title: String,
    pub image_url: Option<String>,
    pub favourites: i64,
    pub owned: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeCollectionPage {
    pub anime_id: i64,
    pub kind: CardKind,
    pub title: String,
    pub cover_url: Option<String>,
    pub owned: i64,
    pub rarity: CollectionRarityCounts,
    pub items: Vec<CollectionItem>,
    pub roster: Vec<RosterCharacter>,
    pub roster_total: usize,
    pub roster_page: usize,
    pub roster_has_more: bool,
    pub roster_available: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionRosterPage {
    pub page: usize,
    pub total: usize,
    pub has_more: bool,
    pub available: bool,
    pub characters: Vec<RosterCharacter>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RosterMeta {
    entity_id: i64,
    title: String,
    image_url: Option<String>,
    favourites: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RosterPageCache {
    characters: Vec<RosterMeta>,
    has_next: bool,
    total: Option<usize>,
}

fn text(value: &Value) -> Option<String> {
    value
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

fn parse_roster_node(node: &Value) -> Option<RosterMeta> {
    let entity_id = node["id"].as_i64().filter(|id| *id > 0)?;
    Some(RosterMeta {
        entity_id,
        title: text(&node["name"]["full"]).unwrap_or_else(|| format!("Character {entity_id}")),
        image_url: text(&node["image"]["large"]),
        favourites: node["favourites"].as_i64().unwrap_or(0),
    })
}

fn parse_roster_block(block: &Value) -> Result<RosterPageCache, String> {
    let nodes = block["nodes"]
        .as_array()
        .ok_or("card roster response is missing media or characters")?;
    let characters: Vec<_> = nodes.iter().filter_map(parse_roster_node).collect();
    let has_next = block["pageInfo"]["hasNextPage"].as_bool().unwrap_or(false);
    let total = block["pageInfo"]["total"]
        .as_u64()
        .and_then(|value| usize::try_from(value).ok());
    if roster_page_has_next_but_no_characters(&characters, has_next) {
        return Err("card roster page is empty but claims another page".into());
    }
    Ok(RosterPageCache {
        characters,
        has_next,
        total,
    })
}

fn roster_query(anime_id: i64, page: usize) -> Value {
    json!({
        "query": format!("query ($id: Int, $page: Int, $perPage: Int) {{ \
            Media(id: $id) {{ characters(page: $page, perPage: $perPage) {{ {ROSTER_FIELDS} }} }} }}"),
        "variables": { "id": anime_id, "page": page, "perPage": ROSTER_PAGE_SIZE }
    })
}

fn roster_pages_query(media_id: i64, pages: &[usize]) -> Value {
    let fields = pages
        .iter()
        .map(|page| {
            format!(
                "page_{page}: characters(page: {page}, perPage: $perPage) {{ {ROSTER_FIELDS} }}"
            )
        })
        .collect::<Vec<_>>()
        .join(" ");
    json!({
        "query": format!("query ($id: Int, $perPage: Int) {{ Media(id: $id) {{ {fields} }} }}"),
        "variables": { "id": media_id, "perPage": ROSTER_PAGE_SIZE }
    })
}

fn is_invalid_token(error: &str) -> bool {
    let lower = error.to_ascii_lowercase();
    lower.contains("invalid token")
        || lower.contains("http 401")
        || lower.contains("http 403")
        || lower.contains("unauthorized")
}

const fn roster_page_has_next_but_no_characters(characters: &[RosterMeta], has_next: bool) -> bool {
    characters.is_empty() && has_next
}

/// Distinct characters from the title's roster for a choice pack. Rarity follows the
/// standard character formula, using the title's popularity as the bonus term.
pub async fn roster_choice_characters(
    app: &AppHandle,
    media_id: i64,
    media_popularity: u32,
    seed: u64,
    proxy: Option<&str>,
) -> Result<Vec<CardNode>, String> {
    let mut characters = Vec::new();
    // A choice pack needs two distinct characters. Three pages (75 entries) are
    // enough for every practical roster and cap the worst case; the previous
    // loop walked up to the AniList depth limit of 200 pages.
    let last_page = max_page_for(ROSTER_PAGE_SIZE as u32).min(ROSTER_INITIAL_PAGES as u32);
    let mut cached_pages = HashMap::new();
    let mut missing = Vec::new();
    for page in 1..=last_page as usize {
        match read_roster_cache(app, media_id, page).await {
            Some(cached) => {
                let has_next = cached.has_next;
                cached_pages.insert(page, cached);
                if !has_next {
                    break;
                }
            }
            None => missing.push(page),
        }
    }
    if missing.len() > 1 {
        match request_roster(
            app,
            media_id,
            roster_pages_query(media_id, &missing),
            proxy,
            true,
        )
        .await
        {
            Ok(response) => {
                for page in missing {
                    let block = &response["data"]["Media"][format!("page_{page}").as_str()];
                    if let Ok(cache) = parse_roster_block(block) {
                        store_roster_cache(app, media_id, page, &cache).await;
                        let has_next = cache.has_next;
                        cached_pages.insert(page, cache);
                        if !has_next {
                            break;
                        }
                    }
                }
            }
            Err(error) if can_retry_smaller_query(&error) => (),
            Err(error) => return Err(error),
        }
    }
    for page in 1..=last_page as usize {
        let cached = match cached_pages.remove(&page) {
            Some(cache) => cache,
            None => cached_roster_page(app, media_id, page, proxy, true).await?,
        };
        characters.extend(cached.characters);
        if !cached.has_next {
            break;
        }
    }
    pick_choice_characters(characters, media_popularity, seed)
}

fn pick_choice_characters(
    characters: Vec<RosterMeta>,
    media_popularity: u32,
    seed: u64,
) -> Result<Vec<CardNode>, String> {
    let pool: Vec<_> = characters
        .into_iter()
        .map(|character| {
            let favourites = u32::try_from(character.favourites.max(0)).unwrap_or(0);
            CardNode {
                kind: CardKind::Character,
                entity_id: character.entity_id,
                title: character.title,
                image_url: character.image_url,
                favourites,
                popularity: media_popularity,
                score: score_for(CardKind::Character, favourites, media_popularity),
            }
        })
        .collect();
    let mut rng = Rng::new(seed ^ 0x5E1E_C7A1);
    let picked = pick_distinct(&pool, CHOICE_PACK_SIZE, &mut rng);
    if picked.len() != CHOICE_PACK_SIZE {
        return Err(INSUFFICIENT_CHOICE_ROSTER.into());
    }
    Ok(picked)
}

async fn roster_request(
    background: bool,
    query: serde_json::Value,
    token: Option<&str>,
    proxy: Option<&str>,
) -> Result<serde_json::Value, String> {
    if background {
        crate::anilist::client::graphql_request_background(query, token, proxy).await
    } else {
        graphql_request(query, token, proxy).await
    }
}

async fn request_roster(
    app: &AppHandle,
    media_id: i64,
    query: Value,
    proxy: Option<&str>,
    background: bool,
) -> Result<Value, String> {
    let token = optional_token(app);
    match roster_request(background, query.clone(), token.as_deref(), proxy).await {
        Err(error) if token.is_some() && is_invalid_token(&error) => {
            tracing::warn!(
                error = error.as_str(),
                media_id,
                "card roster token rejected; retrying anonymously"
            );
            roster_request(background, query, None, proxy).await
        }
        result => result,
    }
}

async fn read_roster_cache(app: &AppHandle, media_id: i64, page: usize) -> Option<RosterPageCache> {
    let key = format!("{media_id}:{page}");

    read_cached_payload_async(app, ROSTER_PAGE_NAMESPACE, &key)
        .await
        .ok()
        .flatten()
        .and_then(|payload| serde_json::from_str(&payload).ok())
}

async fn store_roster_cache(app: &AppHandle, media_id: i64, page: usize, cache: &RosterPageCache) {
    let key = format!("{media_id}:{page}");
    if let Ok(payload) = serde_json::to_string(cache) {
        if let Err(error) = put_app_cache_async(
            app.clone(),
            ROSTER_PAGE_NAMESPACE.to_string(),
            key,
            payload,
            Some(ROSTER_TTL_SECONDS),
        )
        .await
        {
            tracing::warn!(
                error = error.as_str(),
                media_id,
                page,
                "card roster cache write failed"
            );
        }
    }
}

async fn cached_roster_page(
    app: &AppHandle,
    media_id: i64,
    page: usize,
    proxy: Option<&str>,
    background: bool,
) -> Result<RosterPageCache, String> {
    if let Some(cache) = read_roster_cache(app, media_id, page).await {
        return Ok(cache);
    }
    let response = request_roster(
        app,
        media_id,
        roster_query(media_id, page),
        proxy,
        background,
    )
    .await?;
    let cache = parse_roster_block(&response["data"]["Media"]["characters"])?;
    store_roster_cache(app, media_id, page, &cache).await;
    Ok(cache)
}

async fn initial_roster(
    app: &AppHandle,
    media_id: i64,
    proxy: Option<&str>,
) -> Result<(Vec<RosterMeta>, usize, bool, Option<usize>), String> {
    let first = cached_roster_page(app, media_id, 1, proxy, false).await?;
    let RosterPageCache {
        characters: first_characters,
        has_next: first_has_next,
        total: first_total,
    } = first;
    let mut characters = first_characters;
    let mut last_page = 1;
    let mut has_more = first_has_next;
    let mut total = first_total;
    if !first_has_next {
        return Ok((characters, last_page, has_more, total));
    }

    // Page one is the only request that must finish before the rest: it
    // carries the total and hasNextPage that bound the initial prefetch.
    let page_count = first_total
        .map_or(ROSTER_INITIAL_PAGES, |total| {
            total.div_ceil(ROSTER_PAGE_SIZE)
        })
        .clamp(1, ROSTER_INITIAL_PAGES);
    if page_count <= 1 {
        return Ok((characters, last_page, has_more, total));
    }

    let pages = futures::future::join_all(
        (2..=page_count).map(|page| cached_roster_page(app, media_id, page, proxy, false)),
    )
    .await;
    for (index, page) in (2..=page_count).zip(pages) {
        match page {
            Ok(cache) => {
                if total.is_none() {
                    total = cache.total;
                }
                has_more = cache.has_next;
                last_page = index;
                characters.extend(cache.characters);
                if !cache.has_next {
                    break;
                }
            }
            Err(error) => {
                tracing::warn!(
                    error = error.as_str(),
                    media_id,
                    page = index,
                    "card roster page unavailable; keeping earlier pages"
                );
                has_more = true;
                break;
            }
        }
    }
    Ok((characters, last_page, has_more, total))
}

fn shelf_from_rows(
    rows: impl Iterator<Item = ShelfRow>,
    sort: &str,
    sort_dir: Option<&str>,
) -> Result<Vec<CollectionShelfItem>, String> {
    let mut grouped: Vec<CollectionShelfItem> = Vec::new();
    for row in rows {
        let collection_kind = row.collection_kind;
        let index = grouped
            .iter()
            .position(|item| item.anime_id == row.anime_id && item.kind == collection_kind);
        let item = if let Some(index) = index {
            &mut grouped[index]
        } else {
            grouped.push(CollectionShelfItem {
                anime_id: row.anime_id,
                kind: row.collection_kind,
                title: row.title.clone(),
                cover_url: row.cover_url.clone(),
                owned: 0,
                rarity: CollectionRarityCounts::default(),
                total_value: 0,
                last_obtained_at: 0,
                total: None,
            });
            grouped.last_mut().expect("just pushed shelf item")
        };
        item.owned += 1;
        item.rarity.add(row.rarity);
        item.total_value += row.value * row.copies;
        item.last_obtained_at = item.last_obtained_at.max(row.last_obtained_at);
    }
    let default_dir = if sort == "title" { "asc" } else { "desc" };
    let ascending = match sort_dir.unwrap_or(default_dir) {
        "asc" => true,
        "desc" => false,
        _ => return Err("unknown collection sort direction".into()),
    };
    match sort {
        "recent" => grouped.sort_by(|left, right| {
            left.last_obtained_at
                .cmp(&right.last_obtained_at)
                .then(left.title.cmp(&right.title))
        }),
        "value" => grouped.sort_by(|left, right| {
            left.total_value
                .cmp(&right.total_value)
                .then(left.owned.cmp(&right.owned))
                .then(left.title.cmp(&right.title))
        }),
        "rarity" => grouped.sort_by(|left, right| {
            left.rarity
                .score()
                .cmp(&right.rarity.score())
                .then(left.owned.cmp(&right.owned))
                .then(left.title.cmp(&right.title))
        }),
        "title" => grouped.sort_by(|left, right| left.title.cmp(&right.title)),
        "kind" => grouped.sort_by(|left, right| {
            kind_rank(left.kind)
                .cmp(&kind_rank(right.kind))
                .then(left.title.cmp(&right.title))
        }),
        // Needs roster totals, so the command sorts it after the totals load.
        "completion" => {}
        "owned" => grouped.sort_by(|left, right| {
            left.owned
                .cmp(&right.owned)
                .then(left.title.cmp(&right.title))
        }),
        _ => return Err("unknown collection sort".into()),
    }
    if !ascending {
        grouped.reverse();
    }
    Ok(grouped)
}

fn sort_by_completion(shelf: &mut Vec<CollectionShelfItem>, ascending: bool) {
    let (mut known, mut unknown): (Vec<_>, Vec<_>) = std::mem::take(shelf)
        .into_iter()
        .partition(|item| item.total.is_some_and(|total| total > 0));
    known.sort_by(|left, right| {
        let left_total = left.total.unwrap_or(1);
        let right_total = right.total.unwrap_or(1);
        (left.owned * right_total)
            .cmp(&(right.owned * left_total))
            .then(left.title.cmp(&right.title))
    });
    if !ascending {
        known.reverse();
    }
    known.append(&mut unknown);
    *shelf = known;
}

const fn kind_rank(kind: CardKind) -> u8 {
    match kind {
        CardKind::Anime => 0,
        CardKind::Manga => 1,
        CardKind::Character => 2,
        CardKind::Staff => 3,
        CardKind::Studio => 4,
    }
}

async fn cached_roster_totals(app: &AppHandle, ids: &[i64]) -> HashMap<i64, i64> {
    let mut totals = HashMap::new();
    for id in ids {
        if let Ok(Some(payload)) =
            read_cached_payload_async(app, ROSTER_TOTALS_NAMESPACE, &id.to_string()).await
        {
            if let Ok(total) = payload.parse::<i64>() {
                totals.insert(*id, total);
            }
        }
    }
    totals
}

async fn exact_roster_total<F, Fut>(mut fetch: F) -> Result<i64, String>
where
    F: FnMut(usize) -> Fut,
    Fut: std::future::Future<Output = Result<RosterPageCache, String>>,
{
    let mut seen = std::collections::HashSet::new();
    // AniList's maximum pagination depth is 5000 entries.
    for page in 1..=5000 / ROSTER_PAGE_SIZE {
        let roster = fetch(page).await?;
        let previous = seen.len();
        seen.extend(
            roster
                .characters
                .iter()
                .map(|character| character.entity_id),
        );
        if !roster.has_next {
            return Ok(seen.len() as i64);
        }
        if seen.len() == previous {
            return Err("card roster pagination made no progress".into());
        }
    }
    Err("card roster exceeded pagination depth; total remains unknown".into())
}

async fn fetch_roster_totals(app: &AppHandle, ids: &[i64], proxy: Option<&str>) {
    for id in ids {
        let total = match exact_roster_total(|page| cached_roster_page(app, *id, page, proxy, true))
            .await
        {
            Ok(total) => total,
            Err(error) => {
                tracing::warn!(media_id = id, %error, "card roster total unavailable");
                break;
            }
        };
        if let Err(error) = put_app_cache_async(
            app.clone(),
            ROSTER_TOTALS_NAMESPACE.to_string(),
            id.to_string(),
            total.to_string(),
            Some(ROSTER_TTL_SECONDS),
        )
        .await
        {
            tracing::warn!(media_id = id, %error, "card roster total cache write failed");
            break;
        }
        if let Err(error) = app.emit("cards-album-metadata-updated", ()) {
            tracing::warn!(%error, "emit card shelf update failed");
        }
    }
}

fn shelf_rows(app: &AppHandle) -> Result<Vec<ShelfRow>, String> {
    let connection = open_database(app)?;
    shelf_rows_in(&connection)
}

fn unlinked_owned_characters(
    connection: &rusqlite::Connection,
) -> Result<Vec<(CardKind, i64)>, String> {
    let mut statement = connection
        .prepare(
            "SELECT DISTINCT c.entity_id
             FROM user_cards c
             JOIN card_meta m ON m.kind = c.kind AND m.entity_id = c.entity_id
             WHERE c.user_id = ?1 AND c.kind = 'character'
               AND m.collection_title IS NOT NULL
               AND m.collection_anime_id IS NULL AND m.collection_manga_id IS NULL",
        )
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([LOCAL_USER_ID], |row| {
            Ok((CardKind::Character, row.get(0)?))
        })
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<_, _>>()
        .map_err(|error| error.to_string())
}

async fn repair_collection_links(app: &AppHandle, proxy: Option<&str>) -> Result<(), String> {
    let keys = unlinked_owned_characters(&open_database(app)?)?;
    for batch in keys.chunks(50) {
        if let Err(error) = refresh_metadata(app, batch, proxy).await {
            tracing::warn!(
                error = error.as_str(),
                "card collection link refresh failed"
            );
            break;
        }
    }
    Ok(())
}

fn shelf_rows_in(connection: &rusqlite::Connection) -> Result<Vec<ShelfRow>, String> {
    let mut statement = connection
        .prepare(
            "SELECT collection_kind, collection_id, MAX(title), MAX(cover_url), kind,
                    entity_id,
                    CASE MAX(CASE rarity WHEN 'legendary' THEN 4 WHEN 'epic' THEN 3 WHEN 'rare' THEN 2 WHEN 'common' THEN 1 ELSE 0 END)
                      WHEN 4 THEN 'legendary' WHEN 3 THEN 'epic' WHEN 2 THEN 'rare' WHEN 1 THEN 'common' ELSE 'junk' END,
                    SUM(value * copies), 1, MAX(last_obtained_at)
             FROM (
                SELECT 'anime' AS collection_kind, c.entity_id AS collection_id,
                       COALESCE(m.title, '') AS title,
                       COALESCE(m.preferred_image_url, m.image_url) AS cover_url,
                       c.kind, c.entity_id, c.rarity, c.value, c.copies, c.last_obtained_at
                FROM user_cards c
                LEFT JOIN card_meta m ON m.kind = c.kind AND m.entity_id = c.entity_id
                WHERE c.user_id = ?1 AND c.kind = 'anime'
                UNION ALL
                SELECT 'manga', c.entity_id,
                       COALESCE(m.title, ''), COALESCE(m.preferred_image_url, m.image_url),
                       c.kind, c.entity_id, c.rarity, c.value, c.copies, c.last_obtained_at
                FROM user_cards c
                LEFT JOIN card_meta m ON m.kind = c.kind AND m.entity_id = c.entity_id
                WHERE c.user_id = ?1 AND c.kind = 'manga'
                UNION ALL
                SELECT 'anime', m.collection_anime_id,
                       COALESCE(m.collection_title, ''), m.collection_cover_url,
                       c.kind, c.entity_id, c.rarity, c.value, c.copies, c.last_obtained_at
                FROM user_cards c
                JOIN card_meta m ON m.kind = c.kind AND m.entity_id = c.entity_id
                WHERE c.user_id = ?1 AND c.kind = 'character'
                  AND m.collection_anime_id IS NOT NULL
                UNION ALL
                SELECT 'manga', m.collection_manga_id,
                       COALESCE(m.collection_title, ''), m.collection_cover_url,
                       c.kind, c.entity_id, c.rarity, c.value, c.copies, c.last_obtained_at
                FROM user_cards c
                JOIN card_meta m ON m.kind = c.kind AND m.entity_id = c.entity_id
                WHERE c.user_id = ?1 AND c.kind = 'character'
                  AND m.collection_manga_id IS NOT NULL
             )
             GROUP BY collection_kind, collection_id, kind, entity_id
             ORDER BY collection_kind, collection_id",
        )
        .map_err(|error| format!("prepare card collections: {error}"))?;
    let rows = statement
        .query_map([LOCAL_USER_ID], |row| {
            let collection_kind: String = row.get(0)?;
            let rarity: String = row.get(6)?;
            Ok(ShelfRow {
                anime_id: row.get(1)?,
                collection_kind: CardKind::from_db(&collection_kind).ok_or_else(|| {
                    rusqlite::Error::InvalidColumnType(
                        0,
                        collection_kind,
                        rusqlite::types::Type::Text,
                    )
                })?,
                title: row.get(2)?,
                cover_url: row.get(3)?,
                rarity: CardRarity::from_db(&rarity).ok_or_else(|| {
                    rusqlite::Error::InvalidColumnType(6, rarity, rusqlite::types::Type::Text)
                })?,
                value: row.get(7)?,
                copies: row.get(8)?,
                last_obtained_at: row.get(9)?,
            })
        })
        .map_err(|error| format!("query card collections: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("collect card collections: {error}"))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn cards_collections(
    app: AppHandle,
    sort: Option<String>,
    sort_dir: Option<String>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<CollectionShelfItem>, String> {
    let mut trace = CommandTrace::start("cards_collections");
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let rows = shelf_rows(&app)?;
    let mut shelf = shelf_from_rows(
        rows.into_iter(),
        sort.as_deref().unwrap_or("owned"),
        sort_dir.as_deref(),
    )?;
    trace.mark("shelf");
    let ids: Vec<i64> = shelf.iter().map(|item| item.anime_id).collect();
    let totals = cached_roster_totals(&app, &ids).await;
    let missing: Vec<i64> = ids
        .iter()
        .copied()
        .filter(|id| !totals.contains_key(id))
        .collect();
    let repair_count = unlinked_owned_characters(&open_database(&app)?)?.len();
    let needs_repair = repair_count > 0;
    if !missing.is_empty() || needs_repair {
        if let Ok(guard) = SHELF_REFRESH.try_lock() {
            let app = app;
            tauri::async_runtime::spawn(async move {
                let _guard = guard;
                if needs_repair {
                    if let Err(error) = repair_collection_links(&app, proxy.as_deref()).await {
                        tracing::warn!(%error, "card shelf link refresh failed");
                    }
                }
                let repaired = open_database(&app)
                    .and_then(|connection| unlinked_owned_characters(&connection))
                    .is_ok_and(|keys| keys.len() < repair_count);
                fetch_roster_totals(&app, &missing, proxy.as_deref()).await;
                if repaired {
                    if let Err(error) = app.emit("cards-album-metadata-updated", ()) {
                        tracing::warn!(%error, "emit card shelf update failed");
                    }
                }
            });
        }
    }
    for item in &mut shelf {
        item.total = totals.get(&item.anime_id).map(|total| 1 + *total);
    }
    trace.mark("totals");
    if sort.as_deref() == Some("completion") {
        sort_by_completion(&mut shelf, sort_dir.as_deref() == Some("asc"));
    }
    let result = Ok(shelf);
    trace.finish(&result);
    result
}

#[tauri::command]
#[allow(non_snake_case, clippy::too_many_lines)]
pub async fn cards_anime_collection(
    app: AppHandle,
    anime_id: i64,
    kind: Option<String>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<AnimeCollectionPage, String> {
    if anime_id <= 0 {
        return Err("invalid media id".into());
    }
    let kind = match kind.as_deref() {
        Some("manga") => CardKind::Manga,
        Some("anime") | None => CardKind::Anime,
        Some(_) => return Err("unknown collection kind".into()),
    };
    let (collection_column, media_kind) = match kind {
        CardKind::Manga => ("collection_manga_id", "manga"),
        _ => ("collection_anime_id", "anime"),
    };
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    repair_collection_links(&app, proxy.as_deref()).await?;
    let connection = open_database(&app)?;
    let items = list_media_collection_items(&connection, LOCAL_USER_ID, kind, anime_id)?;
    let title: String = connection
        .query_row(
            &format!(
                "SELECT COALESCE(
                (SELECT collection_title FROM card_meta
                 WHERE {collection_column} = ?1 AND collection_title IS NOT NULL
                 LIMIT 1),
                (SELECT title FROM card_meta WHERE kind = ?2 AND entity_id = ?1),
                ''
             )"
            ),
            rusqlite::params![anime_id, media_kind],
            |row| row.get(0),
        )
        .unwrap_or_default();
    let cover_url: Option<String> = connection
        .query_row(
            &format!(
                "SELECT COALESCE(
                (SELECT collection_cover_url FROM card_meta
                 WHERE {collection_column} = ?1 AND collection_cover_url IS NOT NULL
                 LIMIT 1),
                (SELECT COALESCE(preferred_image_url, image_url) FROM card_meta WHERE kind = ?2 AND entity_id = ?1)
             )"
            ),
            rusqlite::params![anime_id, media_kind],
            |row| row.get(0),
        )
        .ok()
        .flatten();
    drop(connection);

    let mut rarity = CollectionRarityCounts::default();
    let mut seen = std::collections::HashSet::new();
    for item in &items {
        if seen.insert(item.entity_id) {
            rarity.add(item.rarity);
        }
    }
    let owned = seen.len() as i64;
    let mut roster_available = true;
    let roster = match initial_roster(&app, anime_id, proxy.as_deref()).await {
        Ok((characters, page, has_more, total)) => {
            let owned_ids: std::collections::HashSet<i64> =
                items.iter().map(|item| item.entity_id).collect();
            let characters = characters
                .into_iter()
                .map(|character| RosterCharacter {
                    owned: owned_ids.contains(&character.entity_id),
                    entity_id: character.entity_id,
                    title: character.title,
                    image_url: character.image_url,
                    favourites: character.favourites,
                })
                .collect::<Vec<_>>();
            let roster_total = total.unwrap_or(characters.len()).max(characters.len());
            (characters, roster_total, page, has_more)
        }
        Err(error) => {
            tracing::warn!(error = error.as_str(), anime_id, "card roster unavailable");
            roster_available = false;
            (Vec::new(), 0, 0, false)
        }
    };

    Ok(AnimeCollectionPage {
        anime_id,
        kind,
        title: if title.trim().is_empty() {
            items
                .iter()
                .find_map(|item| item.collection_title.clone())
                .unwrap_or_else(|| format!("Anime #{anime_id}"))
        } else {
            title
        },
        cover_url,
        owned,
        rarity,
        roster_total: roster.1,
        roster_page: roster.2,
        roster_has_more: roster.3,
        roster_available,
        roster: roster.0,
        items,
    })
}

fn owned_character_ids(
    app: &AppHandle,
    media_id: i64,
    kind: CardKind,
) -> Result<std::collections::HashSet<i64>, String> {
    let connection = open_database(app)?;
    let items = list_media_collection_items(&connection, LOCAL_USER_ID, kind, media_id)?;
    Ok(items
        .into_iter()
        .filter(|item| item.kind == CardKind::Character)
        .map(|item| item.entity_id)
        .collect())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn cards_collection_roster(
    app: AppHandle,
    media_id: i64,
    kind: Option<String>,
    page: usize,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<CollectionRosterPage, String> {
    if media_id <= 0 {
        return Err("invalid media id".into());
    }
    if page == 0 {
        return Err("invalid roster page".into());
    }
    let kind = match kind.as_deref() {
        Some("manga") => CardKind::Manga,
        Some("anime") | None => CardKind::Anime,
        Some(_) => return Err("unknown collection kind".into()),
    };
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let cache = cached_roster_page(&app, media_id, page, proxy.as_deref(), false).await?;
    let owned = owned_character_ids(&app, media_id, kind)?;
    let characters = cache
        .characters
        .into_iter()
        .map(|character| RosterCharacter {
            owned: owned.contains(&character.entity_id),
            entity_id: character.entity_id,
            title: character.title,
            image_url: character.image_url,
            favourites: character.favourites,
        })
        .collect::<Vec<_>>();
    Ok(CollectionRosterPage {
        page,
        total: cache
            .total
            .unwrap_or(characters.len())
            .max(characters.len()),
        has_more: cache.has_next,
        available: true,
        characters,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn count_page(ids: &[i64], has_next: bool) -> RosterPageCache {
        RosterPageCache {
            characters: ids
                .iter()
                .map(|id| RosterMeta {
                    entity_id: *id,
                    title: id.to_string(),
                    image_url: None,
                    favourites: 0,
                })
                .collect(),
            has_next,
            total: Some(500),
        }
    }

    #[tokio::test]
    async fn exact_total_ignores_placeholder_totals_and_deduplicates_pages() {
        let mut pages = vec![count_page(&[1, 2], true), count_page(&[2, 3], false)].into_iter();
        let total = exact_roster_total(|_| std::future::ready(Ok(pages.next().unwrap()))).await;
        assert_eq!(total.unwrap(), 3);
    }

    #[tokio::test]
    async fn exact_total_keeps_failed_or_repeating_rosters_unknown() {
        let mut pages = vec![Ok(count_page(&[1], true)), Err("429".to_string())].into_iter();
        assert_eq!(
            exact_roster_total(|_| std::future::ready(pages.next().unwrap()))
                .await
                .unwrap_err(),
            "429"
        );
        assert!(
            exact_roster_total(|_| std::future::ready(Ok(count_page(&[1], true))))
                .await
                .is_err()
        );
        assert_eq!(
            exact_roster_total(|_| std::future::ready(Ok(count_page(&[], false))))
                .await
                .unwrap(),
            0
        );
    }

    #[test]
    fn choice_pack_can_draw_from_the_entire_roster_without_duplicates() {
        let roster: Vec<_> = (1..=30)
            .map(|entity_id| RosterMeta {
                entity_id,
                title: entity_id.to_string(),
                image_url: None,
                favourites: 0,
            })
            .collect();
        let mut drawn = std::collections::HashSet::new();
        for seed in 1..=32 {
            let picked = pick_choice_characters(roster.clone(), 0, seed).unwrap();
            assert_eq!(picked.len(), 2);
            assert_ne!(picked[0].entity_id, picked[1].entity_id);
            assert!(picked.iter().all(|card| card.kind == CardKind::Character));
            drawn.extend(picked.into_iter().map(|card| card.entity_id));
        }
        assert!(drawn.iter().any(|id| *id > 25));
        assert!(pick_choice_characters(vec![roster[0].clone(); 2], 0, 1).is_err());
    }

    #[test]
    fn an_empty_roster_page_is_only_rejected_when_it_promises_more() {
        // AniList returns `nodes: []` with `hasNextPage: false` past the shown
        // window (and even a page-scoped `total`), which is the end of the
        // roster, not a failure.
        assert!(!roster_page_has_next_but_no_characters(&[], false));
        assert!(roster_page_has_next_but_no_characters(&[], true));
    }

    #[test]
    fn roster_query_braces_balance_so_anilist_accepts_it() {
        let query = roster_query(20789, 1);
        let text = query["query"].as_str().expect("roster query string");
        let mut depth = 0i32;
        for character in text.chars() {
            match character {
                '{' => depth += 1,
                '}' => depth -= 1,
                _ => {}
            }
            assert!(depth >= 0, "roster query closes before it opens: {text}");
        }
        assert_eq!(depth, 0, "roster query is unbalanced: {text}");
        assert!(text.contains("nodes { id name { full } image { large } favourites }"));
    }

    #[test]
    fn roster_parses_one_page_and_reads_the_next_marker() {
        let response = json!({
            "data": { "Media": { "characters": {
                "pageInfo": { "hasNextPage": true, "total": 212 },
                "nodes": [
                    { "id": 1, "name": { "full": "Levi" },
                      "image": { "large": "https://img/levi.jpg" }, "favourites": 10 },
                    { "id": 2, "name": { "full": "  " }, "favourites": 0 }
                ]
            } } }
        });
        let RosterPageCache {
            characters,
            has_next,
            total,
        } = parse_roster_block(&response["data"]["Media"]["characters"]).unwrap();
        assert!(has_next);
        assert_eq!(total, Some(212));
        assert_eq!(characters.len(), 2);
        assert_eq!(characters[0].title, "Levi");
        assert_eq!(
            characters[0].image_url.as_deref(),
            Some("https://img/levi.jpg")
        );
        assert_eq!(characters[1].title, "Character 2");
    }

    #[test]
    fn only_auth_errors_trigger_the_public_roster_retry() {
        assert!(is_invalid_token("Invalid token"));
        assert!(is_invalid_token("AniList HTTP 401 Unauthorized"));
        assert!(is_invalid_token("AniList HTTP 403"));
        assert!(!is_invalid_token("AniList rate limit exceeded"));
        assert!(!is_invalid_token("AniList request failed: timed out"));
    }

    #[test]
    fn an_empty_or_null_roster_media_is_rejected_before_caching() {
        assert!(parse_roster_block(&Value::Null).is_err());
        assert!(parse_roster_block(&json!({})).is_err());
        assert!(parse_roster_block(&json!({ "nodes": [] })).is_ok());
    }

    #[test]
    fn choice_roster_batches_only_requested_pages_and_reads_each_alias() {
        let query = roster_pages_query(210_482, &[1, 3]);
        let text = query["query"].as_str().unwrap();
        assert!(text.contains("page_1: characters(page: 1, perPage: $perPage)"));
        assert!(text.contains("page_3: characters(page: 3, perPage: $perPage)"));
        assert!(!text.contains("page_2:"));
        assert_eq!(query["variables"]["perPage"], ROSTER_PAGE_SIZE);
        let response = json!({ "data": { "Media": {
            "page_1": { "nodes": [{ "id": 11 }], "pageInfo": { "hasNextPage": true } },
            "page_3": { "nodes": [{ "id": 33 }], "pageInfo": { "hasNextPage": false } }
        } } });
        let media = &response["data"]["Media"];
        assert!(parse_roster_block(&media["page_1"]).unwrap().has_next);
        let last = parse_roster_block(&media["page_3"]).unwrap();
        assert!(!last.has_next);
        assert_eq!(last.characters[0].entity_id, 33);
        assert!(parse_roster_block(&media["page_2"]).is_err());
    }

    fn shelf_row(
        anime_id: i64,
        title: &str,
        rarity: CardRarity,
        value: i64,
        copies: i64,
        last_obtained_at: i64,
    ) -> ShelfRow {
        ShelfRow {
            anime_id,
            collection_kind: CardKind::Anime,
            title: title.to_string(),
            cover_url: None,
            rarity,
            value,
            copies,
            last_obtained_at,
        }
    }

    #[test]
    fn shelf_groups_variants_into_one_anime_and_keeps_rarity_counts() {
        let rows = vec![
            shelf_row(1, "Anime", CardRarity::Rare, 5, 2, 10),
            shelf_row(1, "Anime", CardRarity::Rare, 5, 2, 10),
            shelf_row(1, "Anime", CardRarity::Epic, 15, 1, 20),
            shelf_row(2, "Other", CardRarity::Junk, 1, 1, 30),
        ];
        let shelf = shelf_from_rows(rows.into_iter(), "owned", None).expect("shelf");
        assert_eq!(shelf.len(), 2);
        assert_eq!(shelf[0].anime_id, 1);
        assert_eq!(shelf[0].owned, 3);
        assert_eq!(shelf[0].rarity.rare, 2);
        assert_eq!(shelf[0].rarity.epic, 1);
        assert_eq!(shelf[0].total_value, 35);
        assert_eq!(shelf[0].last_obtained_at, 20);
    }

    #[test]
    fn shelf_groups_legacy_variant_rows_and_preserves_total_value() {
        let connection = rusqlite::Connection::open_in_memory().unwrap();
        crate::app_db::schema::initialize_schema(&connection).unwrap();
        connection.execute("INSERT INTO card_meta (kind, entity_id, title, collection_anime_id, fetched_at) VALUES ('character', 45627, 'Levi', 16498, 1)", []).unwrap();
        connection.execute("INSERT INTO user_cards (user_id,kind,entity_id,rarity,variant,copies,value,first_obtained_at,last_obtained_at) VALUES (?1,'character',45627,'rare','normal',2,8,10,20), (?1,'character',45627,'epic','foil',1,20,30,40)", [LOCAL_USER_ID]).unwrap();
        let rows = shelf_rows_in(&connection).unwrap();
        let shelf = shelf_from_rows(rows.into_iter(), "owned", None).unwrap();
        assert_eq!(shelf.len(), 1);
        assert_eq!(shelf[0].owned, 1);
        assert_eq!(shelf[0].total_value, 36);
        assert_eq!(shelf[0].rarity.epic, 1);
        assert_eq!(shelf[0].last_obtained_at, 40);
    }

    #[test]
    fn collection_link_repair_selects_only_owned_unlinked_characters() {
        let connection = rusqlite::Connection::open_in_memory().unwrap();
        crate::app_db::schema::initialize_schema(&connection).unwrap();
        connection
            .execute_batch(
                "INSERT INTO card_meta
                (kind, entity_id, title, collection_title, collection_manga_id, fetched_at)
             VALUES ('character', 1, 'Unlinked', 'Manga', NULL, 1),
                    ('character', 2, 'Linked', 'Manga', 10, 1),
                    ('character', 3, 'Unowned', 'Manga', NULL, 1);",
            )
            .unwrap();
        connection.execute(
            "INSERT INTO user_cards
                (user_id, kind, entity_id, rarity, variant, copies, value, first_obtained_at, last_obtained_at)
             VALUES (?1, 'character', 1, 'rare', 'normal', 1, 1, 1, 1),
                    (?1, 'character', 1, 'rare', 'foil', 1, 1, 1, 1),
                    (?1, 'character', 2, 'rare', 'normal', 1, 1, 1, 1)",
            [LOCAL_USER_ID],
        ).unwrap();
        assert_eq!(
            unlinked_owned_characters(&connection).unwrap(),
            vec![(CardKind::Character, 1)]
        );
    }

    #[test]
    fn shelf_sorts_by_value_recent_rarity_and_title() {
        let rows = vec![
            shelf_row(1, "Zeta", CardRarity::Common, 3, 5, 10),
            shelf_row(2, "Alpha", CardRarity::Legendary, 40, 1, 30),
            shelf_row(3, "Beta", CardRarity::Rare, 5, 2, 20),
        ];
        let by_value =
            shelf_from_rows(rows.clone().into_iter(), "value", None).expect("value shelf");
        assert_eq!(by_value[0].anime_id, 2);
        assert_eq!(by_value[2].anime_id, 3);

        let by_recent =
            shelf_from_rows(rows.clone().into_iter(), "recent", None).expect("recent shelf");
        assert_eq!(by_recent[0].anime_id, 2);
        assert_eq!(by_recent[2].anime_id, 1);

        let by_rarity =
            shelf_from_rows(rows.clone().into_iter(), "rarity", None).expect("rarity shelf");
        assert_eq!(by_rarity[0].anime_id, 2);

        let by_title =
            shelf_from_rows(rows.clone().into_iter(), "title", None).expect("title shelf");
        assert_eq!(by_title[0].anime_id, 2);

        let mut owned_rows = rows.clone();
        owned_rows.push(shelf_row(3, "Beta", CardRarity::Common, 1, 1, 25));
        owned_rows.push(shelf_row(3, "Beta", CardRarity::Epic, 1, 1, 26));
        let by_owned =
            shelf_from_rows(owned_rows.into_iter(), "owned", Some("desc")).expect("owned shelf");
        assert_eq!(by_owned[0].anime_id, 3);
        assert_eq!(by_owned[0].owned, 3);

        let by_value_asc = shelf_from_rows(rows.clone().into_iter(), "value", Some("asc"))
            .expect("ascending value shelf");
        assert_eq!(by_value_asc[0].anime_id, 3);
        let newest_title_desc = shelf_from_rows(rows.clone().into_iter(), "title", Some("desc"))
            .expect("descending title shelf");
        assert_eq!(newest_title_desc[0].anime_id, 1);
        let mut kind_rows = rows.clone();
        let mut manga = shelf_row(4, "Manga", CardRarity::Common, 1, 1, 5);
        manga.collection_kind = CardKind::Manga;
        kind_rows.push(manga);
        let by_kind =
            shelf_from_rows(kind_rows.into_iter(), "kind", Some("asc")).expect("kind shelf");
        assert_eq!(by_kind.last().map(|item| item.anime_id), Some(4));
        assert_eq!(by_kind[0].kind, CardKind::Anime);
        assert!(shelf_from_rows(rows.clone().into_iter(), "bogus", None).is_err());
        assert!(shelf_from_rows(rows.into_iter(), "value", Some("sideways")).is_err());
    }

    #[test]
    fn completion_sort_puts_full_collections_first_in_both_directions() {
        let mut shelf = vec![
            CollectionShelfItem {
                anime_id: 1,
                kind: CardKind::Anime,
                title: "Half".into(),
                cover_url: None,
                owned: 5,
                rarity: CollectionRarityCounts::default(),
                total_value: 0,
                last_obtained_at: 0,
                total: Some(10),
            },
            CollectionShelfItem {
                anime_id: 2,
                kind: CardKind::Anime,
                title: "Full".into(),
                cover_url: None,
                owned: 10,
                rarity: CollectionRarityCounts::default(),
                total_value: 0,
                last_obtained_at: 0,
                total: Some(10),
            },
            CollectionShelfItem {
                anime_id: 3,
                kind: CardKind::Manga,
                title: "Unknown".into(),
                cover_url: None,
                owned: 1,
                rarity: CollectionRarityCounts::default(),
                total_value: 0,
                last_obtained_at: 0,
                total: None,
            },
        ];
        sort_by_completion(&mut shelf, false);
        assert_eq!(
            shelf.iter().map(|item| item.anime_id).collect::<Vec<_>>(),
            vec![2, 1, 3]
        );
        sort_by_completion(&mut shelf, true);
        assert_eq!(
            shelf.iter().map(|item| item.anime_id).collect::<Vec<_>>(),
            vec![1, 2, 3]
        );
    }

    #[test]
    fn roster_starts_with_three_pages_of_the_anilist_maximum() {
        assert_eq!(ROSTER_PAGE_SIZE, 25);
        assert_eq!(ROSTER_INITIAL_PAGES, 3);
        assert_eq!(ROSTER_PAGE_SIZE * ROSTER_INITIAL_PAGES, 75);
        assert_eq!(ROSTER_TTL_SECONDS, 7 * 24 * 60 * 60);
    }

    #[tokio::test]
    async fn shelf_refresh_excludes_duplicate_work_and_releases_after_abort() {
        for _ in 0..3 {
            let guard = SHELF_REFRESH.try_lock().unwrap();
            assert!(SHELF_REFRESH.try_lock().is_err());
            let task = tokio::spawn(async move {
                let _guard = guard;
                std::future::pending::<()>().await;
            });
            task.abort();
            assert!(task.await.unwrap_err().is_cancelled());
        }
        assert!(SHELF_REFRESH.try_lock().is_ok());
    }
}
