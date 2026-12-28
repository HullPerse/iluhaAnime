#![allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap
)]

use serde::Serialize;

use super::auth::{
    get_anilist_lists, load_token, optional_token, parse_ani_profile, parse_ani_user,
    AniListCollection, AniUser, AniUserProfile,
};
use super::client::graphql_request;
use super::media::{
    cached_media_json, media_detail_selection, parse_animedia, store_media_json, AniAnimeStaffEdge,
    AniCharacterDetail, AniCharacterEdge, AniMedia, AniMediaEdge, AniPersonNode,
    AniStaffCharacterEdge, AniStaffDetail, AniVoiceActor, MEDIA_CACHE_DETAIL,
};
use crate::scrapers::clients::resolve_proxy;

#[derive(Debug, Serialize)]
pub struct AniRecommendation {
    pub id: u64,
    pub title: String,
    pub cover_url: Option<String>,
    pub episodes: Option<i32>,
    pub score: Option<i32>,
    pub format: Option<String>,
    pub recommendation_rating: i32,
}

#[derive(Debug, Serialize)]
pub struct AniImage {
    pub medium: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AniTitle {
    pub romaji: String,
    pub english: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct FavouriteAnime {
    pub id: i64,
    pub title: AniTitle,
    pub cover_image: Option<AniImage>,
    pub mean_score: Option<f64>,
    pub format: Option<String>,
}

fn parse_favourite_nodes(nodes: &[serde_json::Value]) -> Vec<FavouriteAnime> {
    nodes
        .iter()
        .map(|n| FavouriteAnime {
            id: n["id"].as_i64().unwrap_or(0),
            title: AniTitle {
                romaji: n["title"]["romaji"].as_str().unwrap_or("").to_string(),
                english: n["title"]["english"].as_str().map(String::from),
            },
            cover_image: n["coverImage"]["medium"].as_str().map(|s| AniImage {
                medium: Some(s.to_string()),
            }),
            mean_score: n["meanScore"].as_f64(),
            format: n["format"].as_str().map(String::from),
        })
        .collect()
}

#[derive(Debug, Serialize)]
pub struct FavouritePerson {
    pub id: i64,
    pub name: String,
    pub image: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct FavouritePeople {
    pub staff: Vec<FavouritePerson>,
    pub characters: Vec<FavouritePerson>,
}

fn parse_favourite_people(nodes: &[serde_json::Value]) -> Vec<FavouritePerson> {
    nodes
        .iter()
        .map(|n| FavouritePerson {
            id: n["id"].as_i64().unwrap_or(0),
            name: n["name"]["full"]
                .as_str()
                .or_else(|| n["name"]["native"].as_str())
                .unwrap_or("")
                .to_string(),
            image: n["image"]["medium"].as_str().map(String::from),
        })
        .collect()
}

const FAVOURITE_PERSON_NODES: &str = "id name { full native } image { medium }";

const FAVOURITE_ANIME_NODES: &str = r"
                                id
                                title { romaji english }
                                coverImage { medium }
                                meanScore
                                format
";

fn parse_favourite_overview(user: &serde_json::Value) -> Result<FavouriteOverview, String> {
    let favs = &user["favourites"];
    let anime = favs["anime"]["nodes"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;
    let staff = favs["staff"]["nodes"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;
    let characters = favs["characters"]["nodes"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;
    Ok(FavouriteOverview {
        anime: parse_favourite_nodes(anime),
        people: FavouritePeople {
            staff: parse_favourite_people(staff),
            characters: parse_favourite_people(characters),
        },
    })
}

#[derive(Debug, Serialize)]
pub struct FavouriteOverview {
    pub anime: Vec<FavouriteAnime>,
    pub people: FavouritePeople,
}

fn favourite_overview_query() -> String {
    format!(
        r"
            query ($userId: Int) {{
                User(id: $userId) {{
                    favourites {{
                        anime {{
                            nodes {{
                                {FAVOURITE_ANIME_NODES}
                            }}
                        }}
                        staff {{ nodes {{ {FAVOURITE_PERSON_NODES} }} }}
                        characters {{ nodes {{ {FAVOURITE_PERSON_NODES} }} }}
                    }}
                }}
            }}
        "
    )
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_favourite_overview(
    app_handle: tauri::AppHandle,
    user_id: i64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<FavouriteOverview, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": favourite_overview_query(),
        "variables": { "userId": user_id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    parse_favourite_overview(&json["data"]["User"])
}

#[derive(Debug, Serialize)]
pub struct AniUserBundle {
    pub user: AniUser,
    pub lists: Vec<AniListCollection>,
    pub favourites: FavouriteOverview,
}

/// One IPC for the signed-in AniList tab: viewer, favourites and lists.
/// The viewer query answers before the id is known, so the list chunk is the
/// only second HTTP call; it was already needed for large collections.
#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anilist_bootstrap(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Option<AniUserBundle>, String> {
    let Ok(token) = load_token(&app_handle) else {
        return Ok(None);
    };
    let body = serde_json::json!({
        "query": format!(
            r"
            query {{
                Viewer {{
                    id name avatar {{ medium }}
                    mediaListOptions {{ scoreFormat }}
                    options {{ titleLanguage }}
                    statistics {{ anime {{ count episodesWatched meanScore }} }}
                    favourites {{
                        anime {{ nodes {{ {anime} }} }}
                        staff {{ nodes {{ {people} }} }}
                        characters {{ nodes {{ {people} }} }}
                    }}
                }}
            }}
        ",
            anime = FAVOURITE_ANIME_NODES,
            people = FAVOURITE_PERSON_NODES
        )
    });
    let proxy = resolve_proxy(proxy_url.clone(), proxyUrl.clone());
    let Ok(json) = graphql_request(body, Some(&token), proxy.as_deref()).await else {
        return Ok(None);
    };
    let viewer = &json["data"]["Viewer"];
    if viewer.is_null() {
        return Ok(None);
    }
    let user = parse_ani_user(viewer);
    let favourites = parse_favourite_overview(viewer)?;
    let lists = get_anilist_lists(app_handle, user.id, None, None, proxy_url, proxyUrl).await?;
    Ok(Some(AniUserBundle {
        user,
        lists,
        favourites,
    }))
}

#[derive(Debug, Serialize)]
pub struct AniFriendBundle {
    pub profile: AniUserProfile,
    pub lists: Vec<AniListCollection>,
    pub favourites: Vec<FavouriteAnime>,
}

/// The friend card, compare panel and favourites shelf open together, so one
/// command loads the profile, favourites and lists instead of three IPCs.
#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anilist_friend_bundle(
    app_handle: tauri::AppHandle,
    user_id: u64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<AniFriendBundle, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": format!(
            r"
            query ($userId: Int) {{
                User(id: $userId) {{
                    id name about bannerImage avatar {{ large medium }}
                    isFollowing isFollower
                    mediaListOptions {{ scoreFormat }}
                    statistics {{ anime {{ count episodesWatched meanScore }} }}
                    favourites {{
                        anime {{ nodes {{ {anime} }} }}
                    }}
                }}
            }}
        ",
            anime = FAVOURITE_ANIME_NODES
        ),
        "variables": { "userId": user_id }
    });
    let proxy = resolve_proxy(proxy_url.clone(), proxyUrl.clone());
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    let user = &json["data"]["User"];
    if user.is_null() {
        return Err("AniList user was not found".to_string());
    }
    let profile = parse_ani_profile(user);
    let favourites = user["favourites"]["anime"]["nodes"]
        .as_array()
        .map(|nodes| parse_favourite_nodes(nodes))
        .unwrap_or_default();
    let lists = get_anilist_lists(app_handle, user_id, None, None, proxy_url, proxyUrl).await?;
    Ok(AniFriendBundle {
        profile,
        lists,
        favourites,
    })
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn toggle_favourite_staff(
    app_handle: tauri::AppHandle,
    staff_id: i64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<FavouritePerson>, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": format!(
            r"
            mutation ($staffId: Int) {{
                ToggleFavourite(staffId: $staffId) {{
                    staff {{ nodes {{ {nodes} }} }}
                }}
            }}
        ",
            nodes = FAVOURITE_PERSON_NODES
        ),
        "variables": { "staffId": staff_id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    let nodes = json["data"]["ToggleFavourite"]["staff"]["nodes"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;
    Ok(parse_favourite_people(nodes))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn toggle_favourite_character(
    app_handle: tauri::AppHandle,
    character_id: i64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<FavouritePerson>, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": format!(
            r"
            mutation ($characterId: Int) {{
                ToggleFavourite(characterId: $characterId) {{
                    characters {{ nodes {{ {nodes} }} }}
                }}
            }}
        ",
            nodes = FAVOURITE_PERSON_NODES
        ),
        "variables": { "characterId": character_id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    let nodes = json["data"]["ToggleFavourite"]["characters"]["nodes"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;
    Ok(parse_favourite_people(nodes))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn toggle_favourite(
    app_handle: tauri::AppHandle,
    anime_id: i64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<FavouriteAnime>, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": r"
            mutation ($animeId: Int) {
                ToggleFavourite(animeId: $animeId) {
                    anime {
                        nodes {
                            id
                            title { romaji english }
                            coverImage { medium }
                            meanScore
                            format
                        }
                    }
                }
            }
        ",
        "variables": { "animeId": anime_id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    let nodes = json["data"]["ToggleFavourite"]["anime"]["nodes"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;
    Ok(parse_favourite_nodes(nodes))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_favourites(
    app_handle: tauri::AppHandle,
    user_id: i64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<FavouriteAnime>, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": format!(
            r"
            query ($userId: Int) {{
                User(id: $userId) {{
                    favourites {{
                        anime {{
                            nodes {{
                                {anime}
                            }}
                        }}
                    }}
                }}
            }}
        ",
            anime = FAVOURITE_ANIME_NODES
        ),
        "variables": { "userId": user_id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    let nodes = json["data"]["User"]["favourites"]["anime"]["nodes"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;
    Ok(parse_favourite_nodes(nodes))
}

const RECOMMENDATION_SEED_QUERY: &str = r"
            query ($userId: Int) {
                MediaListCollection(userId: $userId, type: ANIME, status: COMPLETED, sort: SCORE_DESC, chunk: 1, perChunk: 10) {
                    lists {
                        name
                        entries {
                            score
                            media { id }
                        }
                    }
                }
            }
        ";

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_profile_recommendations(
    app_handle: tauri::AppHandle,
    user_id: u64,
    media_type: Option<super::media::AniMediaType>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AniRecommendation>, String> {
    let token = load_token(&app_handle)?;

    let list_body = serde_json::json!({
        "query": if matches!(media_type, Some(super::media::AniMediaType::Manga)) { RECOMMENDATION_SEED_QUERY.replace("type: ANIME", "type: MANGA") } else { RECOMMENDATION_SEED_QUERY.to_string() },
        "variables": { "userId": user_id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let list_json = graphql_request(list_body, Some(&token), proxy.as_deref()).await?;
    let lists = list_json["data"]["MediaListCollection"]["lists"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;

    let mut scored: Vec<(u64, f64)> = Vec::new();
    let mut completed_ids = std::collections::HashSet::new();
    for list in lists {
        let name = list["name"].as_str().unwrap_or("");
        if name.to_uppercase() != "COMPLETED" {
            continue;
        }
        if let Some(entries) = list["entries"].as_array() {
            for entry in entries {
                let score = entry["score"].as_f64().unwrap_or(0.0);
                if let Some(media_id) = entry["media"]["id"].as_u64() {
                    scored.push((media_id, score));
                    completed_ids.insert(media_id);
                }
            }
        }
    }
    scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    let top_ids: Vec<u64> = scored.into_iter().take(5).map(|(id, _)| id).collect();

    if top_ids.is_empty() {
        return Ok(Vec::new());
    }

    let rec_body = serde_json::json!({
        "query": r"
            query ($ids: [Int]) {
                Page(page: 1, perPage: 50) {
                    media(id_in: $ids) {
                        recommendations(page: 1, perPage: 10, sort: RATING_DESC) {
                            nodes {
                                mediaRecommendation {
                                    id
                                    title { romaji english native }
                                    episodes, averageScore, format
                                    coverImage { medium large }
                                }
                                rating
                            }
                        }
                    }
                }
            }
        ",
        "variables": { "ids": top_ids }
    });
    let rec_json = graphql_request(rec_body, Some(&token), proxy.as_deref()).await?;

    let media_list = rec_json["data"]["Page"]["media"]
        .as_array()
        .ok_or_else(|| "Unexpected response".to_string())?;

    let mut seen = std::collections::HashSet::new();
    let mut result: Vec<AniRecommendation> = Vec::new();
    for media in media_list {
        if let Some(nodes) = media["recommendations"]["nodes"].as_array() {
            for r in nodes {
                let m = &r["mediaRecommendation"];
                let media_id = m["id"].as_u64().unwrap_or(0);
                if !seen.insert(media_id) {
                    continue;
                }
                if completed_ids.contains(&media_id) {
                    continue;
                }
                let title = m["title"]["romaji"]
                    .as_str()
                    .or_else(|| m["title"]["english"].as_str())
                    .unwrap_or("Unknown");
                result.push(AniRecommendation {
                    id: media_id,
                    title: title.to_string(),
                    cover_url: m["coverImage"]["medium"].as_str().map(String::from),
                    episodes: m["episodes"].as_i64().map(|n| n as i32),
                    score: m["averageScore"].as_i64().map(|n| n as i32),
                    format: m["format"].as_str().map(String::from),
                    recommendation_rating: r["rating"].as_i64().unwrap_or(0) as i32,
                });
            }
        }
    }

    Ok(result)
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anime_recommendations(
    app_handle: tauri::AppHandle,
    id: u64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AniRecommendation>, String> {
    let body = serde_json::json!({
        "query": r"
            query ($id: Int) {
                Media(id: $id) {
                    recommendations(page: 1, perPage: 25, sort: RATING_DESC) {
                        nodes {
                            mediaRecommendation {
                                id
                                title { romaji english }
                                episodes, averageScore, format
                                coverImage { medium }
                            }
                            rating
                        }
                    }
                }
            }
        ",
        "variables": { "id": id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    let nodes = json["data"]["Media"]["recommendations"]["nodes"]
        .as_array()
        .ok_or_else(|| "Failed to parse recommendations".to_string())?;
    Ok(parse_recommendation_nodes(nodes))
}
#[derive(Debug, Serialize)]
pub struct AniActivity {
    pub id: u64,
    pub created_at: i64,
    pub activity_type: String,
    pub status: Option<String>,
    pub progress: Option<String>,
    pub text: Option<String>,
    pub media_id: Option<u64>,
    pub media_title: Option<String>,
    pub media_cover: Option<String>,
    pub user_id: u64,
    pub user_name: String,
    pub user_avatar: Option<String>,
    pub like_count: u32,
    pub is_liked: bool,
}

fn normalize_activity_status(raw: &str) -> String {
    let lower = raw.to_lowercase();
    match lower.as_str() {
        "plans to watch" | "plans to read" => return "PLANNING".to_string(),
        "completed" | "read completed" => return "COMPLETED".to_string(),
        _ => {}
    }
    for needle in ["dropped", "drop "] {
        if lower.contains(needle) {
            return "DROPPED".to_string();
        }
    }
    for needle in ["paused", "pause "] {
        if lower.contains(needle) {
            return "PAUSED".to_string();
        }
    }
    for needle in ["reread", "rewatch", "replay", "repeat"] {
        if lower.contains(needle) {
            return "REPEATING".to_string();
        }
    }
    if lower.contains("complete") || lower.contains("finish") {
        return "COMPLETED".to_string();
    }
    for needle in ["watch", "read", "start", "current"] {
        if lower.contains(needle) {
            return "CURRENT".to_string();
        }
    }
    raw.to_string()
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anilist_activity(
    app_handle: tauri::AppHandle,
    user_ids: Vec<u64>,
    media_type: Option<super::media::AniMediaType>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AniActivity>, String> {
    let manga = matches!(media_type, Some(super::media::AniMediaType::Manga));
    let requested_type = if manga { "MANGA" } else { "ANIME" };
    let body = serde_json::json!({
        "query": r"
            query ($userIds: [Int], $page: Int, $types: [ActivityType]) {
                Page(page: $page, perPage: 50) {
                    activities(userId_in: $userIds, type_in: $types, sort: ID_DESC) {
                        ... on ListActivity {
                            id
                            createdAt
                            status
                            progress
                            likeCount
                            isLiked
                            media { id type title { romaji english } coverImage { medium } }
                            user { id name avatar { medium } }
                        }
                        ... on TextActivity {
                            id
                            createdAt
                            text
                            likeCount
                            isLiked
                            user { id name avatar { medium } }
                        }
                    }
                }
            }
        ",
        "variables": { "userIds": user_ids, "page": 1, "types": if manga { ["MANGA_LIST", "TEXT"] } else { ["ANIME_LIST", "TEXT"] } }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    let activities = json["data"]["Page"]["activities"]
        .as_array()
        .ok_or_else(|| "Failed to parse activities".to_string())?;
    Ok(activities
        .iter()
        .filter_map(|a| {
            let user = &a["user"];
            let a_type = if a["status"].is_string() {
                "list"
            } else {
                "text"
            };
            if a_type == "list" && a["media"]["type"].as_str() != Some(requested_type) {
                return None;
            }
            Some(AniActivity {
                id: a["id"].as_u64().unwrap_or(0),
                created_at: a["createdAt"].as_i64().unwrap_or(0),
                activity_type: a_type.to_string(),
                status: a["status"].as_str().map(normalize_activity_status),
                progress: a["progress"].as_str().map(String::from),
                text: a["text"].as_str().map(String::from),
                media_id: a["media"]["id"].as_u64(),
                media_title: a["media"]["title"]["romaji"]
                    .as_str()
                    .or_else(|| a["media"]["title"]["english"].as_str())
                    .map(String::from),
                media_cover: a["media"]["coverImage"]["medium"]
                    .as_str()
                    .map(String::from),
                user_id: user["id"].as_u64().unwrap_or(0),
                user_name: user["name"].as_str().unwrap_or("").to_string(),
                user_avatar: user["avatar"]["medium"].as_str().map(String::from),
                like_count: a["likeCount"].as_u64().unwrap_or(0) as u32,
                is_liked: a["isLiked"].as_bool().unwrap_or(false),
            })
        })
        .collect())
}

#[derive(Debug, Serialize)]
pub struct ActivityLikeState {
    pub like_count: u32,
    pub is_liked: bool,
}

#[derive(Debug, Serialize)]
pub struct AniSiteNotification {
    pub id: u64,
    pub kind: String,
    pub created_at: i64,
    pub context: Option<String>,
    pub contexts: Vec<String>,
    pub user_id: Option<u64>,
    pub user_name: Option<String>,
    pub user_avatar: Option<String>,
    pub anime_id: Option<u64>,
    pub anime_title: Option<String>,
    pub anime_cover: Option<String>,
    pub episode: Option<i32>,
    pub activity_id: Option<u64>,
    pub text: Option<String>,
}

fn parse_site_notification(kind: &str, n: &serde_json::Value) -> Option<AniSiteNotification> {
    let user = &n["user"];
    let media = &n["media"];
    if (kind == "sequel" || kind == "merged")
        && media["type"].as_str().is_some_and(|t| t == "MANGA")
    {
        return None;
    }
    let deleted_titles = n["deletedMediaTitles"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|t| t.as_str().map(String::from))
                .collect::<Vec<_>>()
                .join(", ")
        })
        .filter(|s| !s.is_empty());
    Some(AniSiteNotification {
        id: n["id"].as_u64()?,
        kind: kind.to_string(),
        created_at: n["createdAt"].as_i64().unwrap_or(0),
        context: n["context"].as_str().map(String::from),
        contexts: n["contexts"]
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(|c| c.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default(),
        user_id: user["id"].as_u64(),
        user_name: user["name"].as_str().map(String::from),
        user_avatar: user["avatar"]["medium"].as_str().map(String::from),
        anime_id: n["animeId"].as_u64().or_else(|| media["id"].as_u64()),
        anime_title: media["title"]["romaji"]
            .as_str()
            .or_else(|| media["title"]["english"].as_str())
            .map(String::from)
            .or_else(|| n["deletedMediaTitle"].as_str().map(String::from)),
        anime_cover: media["coverImage"]["medium"].as_str().map(String::from),
        episode: n["episode"].as_i64().map(|e| e as i32),
        activity_id: n["activityId"].as_u64(),
        text: n["text"].as_str().map(String::from).or(deleted_titles),
    })
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anilist_notifications(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AniSiteNotification>, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": r"
            query {
                Page(page: 1, perPage: 50) {
                    notifications {
                        ... on AiringNotification {
                            __typename id createdAt episode animeId contexts
                            media { id title { romaji english } coverImage { medium } }
                        }
                        ... on ActivityLikeNotification {
                            __typename id createdAt activityId context
                            user { id name avatar { medium } }
                        }
                        ... on ActivityReplyNotification {
                            __typename id createdAt activityId context
                            user { id name avatar { medium } }
                        }
                        ... on FollowingNotification {
                            __typename id createdAt context
                            user { id name avatar { medium } }
                        }
                        ... on ActivityMentionNotification {
                            __typename id createdAt activityId context
                            user { id name avatar { medium } }
                        }
                        ... on ActivityReplySubscribedNotification {
                            __typename id createdAt activityId context
                            user { id name avatar { medium } }
                        }
                        ... on RelatedMediaAdditionNotification {
                            __typename id createdAt context
                            media { id type title { romaji english } coverImage { medium } }
                        }
                        ... on MediaMergeNotification {
                            __typename id createdAt context deletedMediaTitles
                            media { id type title { romaji english } coverImage { medium } }
                        }
                        ... on MediaDeletionNotification {
                            __typename id createdAt context deletedMediaTitle
                        }
                    }
                }
            }
        ",
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    let items = json["data"]["Page"]["notifications"]
        .as_array()
        .ok_or_else(|| "Failed to parse notifications".to_string())?;
    Ok(items
        .iter()
        .filter_map(|n| match n["__typename"].as_str() {
            Some("AiringNotification") => parse_site_notification("airing", n),
            Some("ActivityLikeNotification") => parse_site_notification("like", n),
            Some("ActivityReplyNotification") => parse_site_notification("reply", n),
            Some("FollowingNotification") => parse_site_notification("following", n),
            Some("ActivityMentionNotification") => parse_site_notification("mention", n),
            Some("ActivityReplySubscribedNotification") => parse_site_notification("subscribed", n),
            Some("RelatedMediaAdditionNotification") => parse_site_notification("sequel", n),
            Some("MediaMergeNotification") => parse_site_notification("merged", n),
            Some("MediaDeletionNotification") => parse_site_notification("deleted", n),
            _ => None,
        })
        .collect())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn toggle_activity_like(
    app_handle: tauri::AppHandle,
    activity_id: i64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<ActivityLikeState, String> {
    let token = load_token(&app_handle)?;
    let body = serde_json::json!({
        "query": r"
            mutation ($id: Int) {
                ToggleLike(id: $id, type: ACTIVITY) {
                    id
                    likeCount
                    isLiked
                }
            }
        ",
        "variables": { "id": activity_id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let json = graphql_request(body, Some(&token), proxy.as_deref()).await?;
    let node = &json["data"]["ToggleLike"];
    Ok(ActivityLikeState {
        like_count: node["likeCount"].as_u64().unwrap_or(0) as u32,
        is_liked: node["isLiked"].as_bool().unwrap_or(false),
    })
}
#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anime_characters(
    app_handle: tauri::AppHandle,
    id: u64,
    page: u64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AniCharacterEdge>, String> {
    let body = serde_json::json!({
        "query": r"
            query ($id: Int, $page: Int) {
                Media(id: $id) {
                    characters(page: $page, perPage: 25) {
                        edges {
                            role
                            node {
                                id
                                name { full native }
                                image { medium }
                                favourites
                                siteUrl
                            }
                            voiceActors(language: JAPANESE, sort: [ID]) {
                                id
                                name { full native }
                                image { medium }
                                language
                            }
                        }
                    }
                }
            }
        ",
        "variables": { "id": id, "page": page }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    let edges = json["data"]["Media"]["characters"]["edges"]
        .as_array()
        .ok_or_else(|| "Failed to parse characters".to_string())?;
    Ok(parse_character_edges(edges))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_character_detail(
    app_handle: tauri::AppHandle,
    id: u64,
    page: u64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<AniCharacterDetail, String> {
    let body = serde_json::json!({
        "query": r"
            query ($id: Int, $page: Int) {
                Character(id: $id) {
                    id
                    name { full native }
                    image { medium }
                    favourites
                    siteUrl
                    media(page: $page, perPage: 50, type: ANIME) {
                        edges {
                            node {
                                id
                                title { romaji english }
                                coverImage { medium }
                            }
                        }
                    }
                }
            }
        ",
        "variables": { "id": id, "page": page }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    Ok(parse_character_detail(&json["data"]["Character"], id))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_staff_characters(
    app_handle: tauri::AppHandle,
    id: u64,
    page: u64,
    char_page: Option<u64>,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<AniStaffDetail, String> {
    let body = serde_json::json!({
        "query": r"
            query ($id: Int, $page: Int, $charPage: Int) {
                Staff(id: $id) {
                    id
                    name { full native }
                    image { medium }
                    description(asHtml: true)
                    favourites
                    siteUrl
                    characters(page: $charPage, perPage: 25) {
                        pageInfo { total }
                        edges {
                            node {
                                id
                                name { full native }
                                image { medium }
                            }
                        }
                    }
                    staffMedia(page: $page, perPage: 25, type: ANIME) {
                        pageInfo { total }
                        edges {
                            node {
                                id
                                title { romaji english }
                                coverImage { medium }
                            }
                        }
                    }
                }
            }
        ",
        "variables": { "id": id, "page": page, "charPage": char_page.unwrap_or(1) }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    Ok(parse_staff_detail(&json["data"]["Staff"]))
}

fn parse_character_detail(c: &serde_json::Value, fallback_id: u64) -> AniCharacterDetail {
    let mut seen = std::collections::HashSet::new();
    let media = c["media"]["edges"]
        .as_array()
        .map(|edges| {
            edges
                .iter()
                .filter_map(|e| {
                    let n = &e["node"];
                    let mid = n["id"].as_u64().unwrap_or(0);
                    if mid == 0 || !seen.insert(mid) {
                        return None;
                    }
                    let title = n["title"]["romaji"]
                        .as_str()
                        .or_else(|| n["title"]["english"].as_str())
                        .unwrap_or("Unknown")
                        .to_string();
                    Some(AniMediaEdge {
                        id: mid,
                        title,
                        cover_url: n["coverImage"]["medium"].as_str().map(String::from),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    AniCharacterDetail {
        node: AniPersonNode {
            id: c["id"].as_u64().unwrap_or(fallback_id),
            name: c["name"]["full"].as_str().unwrap_or("Unknown").to_string(),
            native_name: c["name"]["native"].as_str().map(String::from),
            image: c["image"]["medium"].as_str().map(String::from),
            favourites: c["favourites"].as_i64(),
            site_url: c["siteUrl"].as_str().map(String::from),
        },
        media,
    }
}

fn parse_staff_detail(s: &serde_json::Value) -> AniStaffDetail {
    let name = s["name"]["full"]
        .as_str()
        .or_else(|| s["name"]["native"].as_str())
        .unwrap_or("Unknown")
        .to_string();

    let mut seen_chars = std::collections::HashSet::new();
    let characters = s["characters"]["edges"]
        .as_array()
        .map(|edges| {
            edges
                .iter()
                .filter_map(|e| {
                    let n = &e["node"];
                    let cid = n["id"].as_u64().unwrap_or(0);
                    if cid == 0 || !seen_chars.insert(cid) {
                        return None;
                    }
                    Some(AniStaffCharacterEdge {
                        id: cid,
                        name: n["name"]["full"].as_str().unwrap_or("").to_string(),
                        image: n["image"]["medium"].as_str().map(String::from),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let mut seen_media = std::collections::HashSet::new();
    let media = s["staffMedia"]["edges"]
        .as_array()
        .map(|edges| {
            edges
                .iter()
                .filter_map(|e| {
                    let n = &e["node"];
                    let mid = n["id"].as_u64().unwrap_or(0);
                    if mid == 0 || !seen_media.insert(mid) {
                        return None;
                    }
                    let title = n["title"]["romaji"]
                        .as_str()
                        .or_else(|| n["title"]["english"].as_str())
                        .unwrap_or("Unknown")
                        .to_string();
                    Some(AniMediaEdge {
                        id: mid,
                        title,
                        cover_url: n["coverImage"]["medium"].as_str().map(String::from),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    AniStaffDetail {
        node: AniPersonNode {
            id: s["id"].as_u64().unwrap_or(0),
            name,
            native_name: s["name"]["native"].as_str().map(String::from),
            image: s["image"]["medium"].as_str().map(String::from),
            favourites: s["favourites"].as_i64(),
            site_url: s["siteUrl"].as_str().map(String::from),
        },
        about: s["description"].as_str().map(String::from),
        character_count: s["characters"]["pageInfo"]["total"]
            .as_u64()
            .unwrap_or_default() as usize,
        media_count: s["staffMedia"]["pageInfo"]["total"]
            .as_u64()
            .unwrap_or_default() as usize,
        characters,
        media,
    }
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anime_staff(
    app_handle: tauri::AppHandle,
    id: u64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AniAnimeStaffEdge>, String> {
    let body = serde_json::json!({
        "query": r"
            query ($id: Int) {
                Media(id: $id) {
                    staff {
                        edges {
                            role
                            node {
                                id
                                name { full native }
                            }
                        }
                    }
                }
            }
        ",
        "variables": { "id": id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    let edges = json["data"]["Media"]["staff"]["edges"]
        .as_array()
        .ok_or_else(|| "Failed to parse staff".to_string())?;
    Ok(parse_anime_staff_edges(edges))
}

fn parse_anime_staff_edges(edges: &[serde_json::Value]) -> Vec<AniAnimeStaffEdge> {
    edges
        .iter()
        .map(|e| AniAnimeStaffEdge {
            role: e["role"].as_str().unwrap_or("").to_string(),
            id: e["node"]["id"].as_u64().unwrap_or(0),
            name: e["node"]["name"]["full"]
                .as_str()
                .or_else(|| e["node"]["name"]["native"].as_str())
                .unwrap_or("")
                .to_string(),
        })
        .collect()
}

const ANIME_FULL_QUERY_TEMPLATE: &str = r"
            query ($id: Int) {
                Media(id: $id) {
                    {SELECTION}
                    characters(page: 1, perPage: 25) {
                        edges {
                            role
                            node {
                                id
                                name { full native }
                                image { medium }
                                favourites
                                siteUrl
                            }
                            voiceActors(language: JAPANESE, sort: [ID]) {
                                id
                                name { full native }
                                image { medium }
                                language
                            }
                        }
                    }
                    staff {
                        edges {
                            role
                            node {
                                id
                                name { full native }
                            }
                        }
                    }
                    recommendations(page: 1, perPage: 25, sort: RATING_DESC) {
                        nodes {
                            mediaRecommendation {
                                id
                                title { romaji english }
                                episodes, averageScore, format
                                coverImage { medium }
                            }
                            rating
                        }
                    }
                }
            }
        ";

#[must_use]
pub fn anime_full_query() -> String {
    ANIME_FULL_QUERY_TEMPLATE.replace("{SELECTION}", &media_detail_selection())
}

#[derive(Debug, Serialize)]
pub struct AniAnimeFull {
    pub media: AniMedia,
    pub characters: Vec<AniCharacterEdge>,
    pub staff: Vec<AniAnimeStaffEdge>,
    pub recommendations: Vec<AniRecommendation>,
}

fn parse_anime_full(m: &serde_json::Value) -> AniAnimeFull {
    AniAnimeFull {
        media: parse_animedia(m),
        characters: m["characters"]["edges"]
            .as_array()
            .map(|edges| parse_character_edges(edges))
            .unwrap_or_default(),
        staff: m["staff"]["edges"]
            .as_array()
            .map(|edges| parse_anime_staff_edges(edges))
            .unwrap_or_default(),
        recommendations: m["recommendations"]["nodes"]
            .as_array()
            .map(|nodes| parse_recommendation_nodes(nodes))
            .unwrap_or_default(),
    }
}

fn parse_recommendation_nodes(nodes: &[serde_json::Value]) -> Vec<AniRecommendation> {
    let mut seen = std::collections::HashSet::new();
    nodes
        .iter()
        .filter_map(|r| {
            let m = &r["mediaRecommendation"];
            let media_id = m["id"].as_u64().unwrap_or(0);
            if media_id == 0 || !seen.insert(media_id) {
                return None;
            }
            let title = m["title"]["romaji"]
                .as_str()
                .or_else(|| m["title"]["english"].as_str())
                .unwrap_or("Unknown");
            Some(AniRecommendation {
                id: media_id,
                title: title.to_string(),
                cover_url: m["coverImage"]["medium"].as_str().map(String::from),
                episodes: m["episodes"].as_i64().map(|n| n as i32),
                score: m["averageScore"].as_i64().map(|n| n as i32),
                format: m["format"].as_str().map(String::from),
                recommendation_rating: r["rating"].as_i64().unwrap_or(0) as i32,
            })
        })
        .collect()
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anime_full(
    app_handle: tauri::AppHandle,
    id: u64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<AniAnimeFull, String> {
    if let Some(cached) = cached_media_json(&app_handle, MEDIA_CACHE_DETAIL, id) {
        return Ok(parse_anime_full(&cached));
    }
    let body = serde_json::json!({
        "query": anime_full_query(),
        "variables": { "id": id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    let m = &json["data"]["Media"];
    if m.is_null() {
        return Err(format!("Anime with id {id} not found"));
    }
    store_media_json(&app_handle, MEDIA_CACHE_DETAIL, id, m);
    Ok(parse_anime_full(m))
}

/// One streaming episode row `AniList` keeps for a title. The thumbnail is the
/// only field the app uses; `title` carries the episode number.
#[derive(Debug, Serialize)]
pub struct AniStreamingEpisode {
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    pub url: String,
    pub site: String,
}

pub const fn streaming_episodes_query() -> &'static str {
    "query ($id: Int) { Media(id: $id) { streamingEpisodes { title thumbnail url site } } }"
}

/// Episode previews of one `AniList` title.
///
/// `AniList` collects a thumbnail per streaming episode for the services it
/// tracks, which is the only per-episode art a stream session can get: the
/// `AnimeLib` episode rows carry no image of their own in most seasons.
#[tauri::command]
#[allow(non_snake_case)]
pub async fn get_anime_streaming_episodes(
    app_handle: tauri::AppHandle,
    id: u64,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AniStreamingEpisode>, String> {
    let body = serde_json::json!({
        "query": streaming_episodes_query(),
        "variables": { "id": id }
    });
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let token = optional_token(&app_handle);
    let json = graphql_request(body, token.as_deref(), proxy.as_deref()).await?;
    let nodes = json["data"]["Media"]["streamingEpisodes"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    Ok(nodes
        .iter()
        .filter_map(|node| {
            let title = node["title"].as_str()?.trim();
            if title.is_empty() {
                return None;
            }
            Some(AniStreamingEpisode {
                title: title.to_string(),
                thumbnail: node["thumbnail"].as_str().map(String::from),
                url: node["url"].as_str().unwrap_or_default().to_string(),
                site: node["site"].as_str().unwrap_or_default().to_string(),
            })
        })
        .collect())
}

fn parse_character_edges(edges: &[serde_json::Value]) -> Vec<AniCharacterEdge> {
    let mut seen = std::collections::HashSet::new();
    edges
        .iter()
        .filter_map(|e| {
            let character_id = e["node"]["id"].as_u64().unwrap_or(0);
            if !seen.insert(character_id) {
                return None;
            }
            let n = &e["node"];
            Some(AniCharacterEdge {
                role: e["role"].as_str().unwrap_or("").to_string(),
                character: AniPersonNode {
                    id: character_id,
                    name: n["name"]["full"].as_str().unwrap_or("").to_string(),
                    native_name: n["name"]["native"].as_str().map(String::from),
                    image: n["image"]["medium"].as_str().map(String::from),
                    favourites: n["favourites"].as_i64(),
                    site_url: n["siteUrl"].as_str().map(String::from),
                },
                voice_actors: e["voiceActors"]
                    .as_array()
                    .map(|vas| {
                        vas.iter()
                            .map(|va| AniVoiceActor {
                                id: va["id"].as_u64().unwrap_or(0),
                                name: va["name"]["full"].as_str().unwrap_or("").to_string(),
                                native_name: va["name"]["native"].as_str().map(String::from),
                                image: va["image"]["medium"].as_str().map(String::from),
                                language: va["language"].as_str().map(String::from),
                            })
                            .collect()
                    })
                    .unwrap_or_default(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recommendation_seed_query_filters_completed_top_on_server() {
        assert!(RECOMMENDATION_SEED_QUERY.contains("status: COMPLETED"));
        assert!(RECOMMENDATION_SEED_QUERY.contains("sort: SCORE_DESC"));
        assert!(RECOMMENDATION_SEED_QUERY.contains("chunk: 1"));
        assert!(RECOMMENDATION_SEED_QUERY.contains("perChunk: 10"));
    }

    #[test]
    fn streaming_episodes_query_asks_for_the_preview_fields_only() {
        let query = streaming_episodes_query();
        assert!(query.contains("Media(id: $id"));
        assert!(query.contains("streamingEpisodes { title thumbnail url site }"));
        assert!(!query.contains("coverImage"));
    }

    #[test]
    fn anime_full_query_fetches_media_characters_and_staff_at_once() {
        let query = anime_full_query();
        assert!(query.contains("Media(id: $id"));
        assert!(query.contains("characters(page: 1, perPage: 25)"));
        assert!(query.contains("staff {"));
        assert!(query.contains("recommendations(page: 1, perPage: 25, sort: RATING_DESC)"));
        assert!(query.contains("mediaRecommendation"));
        assert!(query.contains("trailer { id site }"));
    }

    #[test]
    fn favourite_overview_query_covers_anime_staff_and_characters_once() {
        let query = favourite_overview_query();
        assert_eq!(query.matches("User(id: $userId)").count(), 1);
        assert!(query.contains("anime {"));
        assert!(query.contains("staff { nodes"));
        assert!(query.contains("characters { nodes"));
    }

    #[test]
    fn character_edges_deduplicate_same_character() {
        let payload = serde_json::json!([
            {
                "role": "MAIN",
                "node": {"id": 95, "name": {"full": "Hero", "native": null}, "image": {"medium": null}},
                "voiceActors": [],
            },
            {
                "role": "SUPPORTING",
                "node": {"id": 95, "name": {"full": "Hero", "native": null}, "image": {"medium": null}},
                "voiceActors": [],
            },
            {
                "role": "MAIN",
                "node": {"id": 96, "name": {"full": "Sidekick", "native": null}, "image": {"medium": null}},
                "voiceActors": [
                    {"id": 7, "name": {"full": "VA", "native": null}, "image": {"medium": null}, "language": "JAPANESE"},
                ],
            },
        ]);
        let edges = parse_character_edges(payload.as_array().unwrap());
        assert_eq!(edges.len(), 2);
        assert_eq!(edges[0].character.id, 95);
        assert_eq!(edges[0].role, "MAIN");
        assert_eq!(edges[1].character.id, 96);
        assert_eq!(edges[1].voice_actors.len(), 1);
    }

    #[test]
    fn character_detail_carries_the_profile_and_drops_duplicate_media() {
        let payload = serde_json::json!({
            "id": 40,
            "name": {"full": "Eren Yeager", "native": "エレン"},
            "image": {"medium": "cover.jpg"},
            "favourites": 1234,
            "siteUrl": "https://anilist.co/character/40",
            "media": {"edges": [
                {"node": {"id": 21, "title": {"romaji": "Shingeki"}, "coverImage": {"medium": null}}},
                {"node": {"id": 21, "title": {"romaji": "Shingeki"}, "coverImage": {"medium": null}}},
            ]},
        });
        let detail = parse_character_detail(&payload, 0);
        assert_eq!(detail.node.id, 40);
        assert_eq!(detail.node.name, "Eren Yeager");
        assert_eq!(detail.node.native_name.as_deref(), Some("エレン"));
        assert_eq!(detail.node.favourites, Some(1234));
        assert_eq!(detail.media.len(), 1);
        assert_eq!(detail.media[0].title, "Shingeki");
    }

    #[test]
    fn character_detail_survives_a_payload_without_lists() {
        let detail = parse_character_detail(&serde_json::json!({}), 77);
        assert_eq!(detail.node.id, 77);
        assert_eq!(detail.node.name, "Unknown");
        assert!(detail.media.is_empty());
        assert_eq!(detail.node.favourites, None);
        assert_eq!(detail.node.site_url, None);
    }

    #[test]
    fn staff_detail_reports_totals_not_loaded_list_lengths() {
        let payload = serde_json::json!({
            "id": 7,
            "name": {"full": "Yuki Kaji", "native": null},
            "image": {"medium": null},
            "description": "<i>Bio</i>",
            "favourites": 999,
            "siteUrl": "https://anilist.co/staff/7",
            "characters": {
                "pageInfo": {"total": 120},
                "edges": [{"node": {"id": 40, "name": {"full": "Eren"}, "image": {"medium": null}}}],
            },
            "staffMedia": {"pageInfo": {"total": 88}, "edges": []},
        });
        let detail = parse_staff_detail(&payload);
        assert_eq!(detail.node.name, "Yuki Kaji");
        assert_eq!(detail.about.as_deref(), Some("<i>Bio</i>"));
        assert_eq!(detail.node.favourites, Some(999));
        assert_eq!(detail.character_count, 120);
        assert_eq!(detail.media_count, 88);
        assert_eq!(detail.characters.len(), 1);
        assert!(detail.media.is_empty());
    }

    #[test]
    fn staff_detail_falls_back_to_the_native_name_and_zero_totals() {
        let payload = serde_json::json!({"name": {"full": null, "native": "梶裕貴"}});
        let detail = parse_staff_detail(&payload);
        assert_eq!(detail.node.name, "梶裕貴");
        assert_eq!(detail.character_count, 0);
        assert_eq!(detail.media_count, 0);
    }
}
