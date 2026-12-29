use reqwest::RequestBuilder;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::sources::asurascansmy;
use super::sources::mangapill;
use super::sources::public_sources;
use super::sources::{
    dex_client, lib_api_request, lib_client, lib_request, parse_search, ranobe_request,
    MangaLibDomain, MangaSearchPage, MangaSource, SourceError,
};

const MAX_FILTER_VALUES: usize = 64;
const MAX_FILTER_VALUE_LEN: usize = 64;
const MAX_QUERY_LEN: usize = 512;
const CATALOG_PAGE_SIZE: u32 = 30;
const RANDOM_SORT: &str = "random_order";
const MANGADEX_TAG_API: &str = "https://api.mangadex.org/manga/tag";
const MANGADEX_CATALOG_API: &str = "https://api.mangadex.org/manga";

const MANGALIB_SORTS: [(&str, &str); 9] = [
    ("rating_score", "По рейтингу"),
    ("rate_avg", "По оценкам"),
    ("views", "По просмотрам"),
    ("name", "По названию (A-Z)"),
    ("rus_name", "По названию (А-Я)"),
    ("releaseDate", "Дата выхода"),
    ("chap_count", "Количество глав"),
    ("last_chapter_at", "Дата обновления"),
    ("created_at", "Дата добавления"),
];

const SORT_TYPES: [(&str, &str); 2] = [("desc", "По убыванию"), ("asc", "По возрастанию")];

const MANGADEX_SORTS: [(&str, &str); 6] = [
    ("followedCount", "По популярности"),
    ("rating", "По рейтингу"),
    ("latestUploadedChapter", "По обновлению"),
    ("createdAt", "По новизне"),
    ("updatedAt", "По дате изменения"),
    ("title", "По названию"),
];

const MANGADEX_STATUSES: [(&str, &str); 4] = [
    ("ongoing", "Продолжается"),
    ("completed", "Завершён"),
    ("hiatus", "Приостановлен"),
    ("cancelled", "Отменён"),
];

const MANGADEX_DEMOGRAPHICS: [(&str, &str); 5] = [
    ("shounen", "Сёнэн"),
    ("shoujo", "Сёдзё"),
    ("seinen", "Сэйнэн"),
    ("josei", "Дзёсэй"),
    ("none", "Без категории"),
];

const MANGADEX_LANGUAGES: [(&str, &str); 4] = [
    ("ja", "Япония"),
    ("ko", "Корея"),
    ("zh", "Китай"),
    ("zh-hk", "Гонконг"),
];

const MANGADEX_CONTENT_RATINGS: [(&str, &str); 4] = [
    ("safe", "Безопасно"),
    ("suggestive", "Намёки"),
    ("erotica", "Эротика"),
    ("pornographic", "18+"),
];

const MANGADEX_TRANSLATED: [(&str, &str); 5] = [
    ("ru", "Русский"),
    ("en", "Английский"),
    ("uk", "Украинский"),
    ("be", "Белорусский"),
    ("kk", "Казахский"),
];

const READ_PAGE_SIZE: u32 = 50;

const READ_SORTS: [(&str, &str); 7] = [
    ("RATING", "По популярности"),
    ("POPULARITY", "Популярность сейчас"),
    ("NAME", "По алфавиту"),
    ("YEAR", "По году"),
    ("USER_RATING", "По рейтингу"),
    ("DATE_CREATE", "Новинки"),
    ("DATE_UPDATE", "По обновлению"),
];

const ASURA_SORTS: [(&str, &str); 5] = [
    ("popular", "По популярности"),
    ("latest", "По обновлению"),
    ("rating", "По рейтингу"),
    ("title", "По названию"),
    ("update", "По дате новинок"),
];

const ASURA_STATUSES: [(&str, &str); 5] = [
    ("ongoing", "Продолжается"),
    ("completed", "Завершён"),
    ("hiatus", "Приостановлен"),
    ("dropped", "Заброшен"),
    ("axed", "Закрыт"),
];

const ASURA_TYPES: [(&str, &str); 3] = [
    ("manhwa", "Манхва"),
    ("manhua", "Маньхуа"),
    ("manga", "Манга"),
];

const ASURASCANS_MY_SORTS: [(&str, &str); 7] = [
    ("viewsCount", "По просмотрам"),
    ("likesCount", "По лайкам"),
    ("chaptersCount", "По главам"),
    ("bookmarksCount", "По закладкам"),
    ("averageRating", "По рейтингу"),
    ("updatedAt", "По обновлению"),
    ("createdAt", "По дате добавления"),
];

const ASURASCANS_MY_FORMATS: [(&str, &str); 2] = [("WEBTOON", "Вебтун"), ("COLORED", "Цветной")];

const ASURASCANS_MY_STATUSES: [(&str, &str); 4] = [
    ("ongoing", "Продолжается"),
    ("completed", "Завершён"),
    ("frozen", "Заморожен"),
    ("announced", "Анонсировано"),
];

const ASURASCANS_MY_COUNTRIES: [(&str, &str); 4] = [
    ("korea", "Корея"),
    ("japan", "Япония"),
    ("china", "Китай"),
    ("other", "Другая"),
];

const WAMANGA_SORTS: [(&str, &str); 5] = [
    ("updatedAt", "По обновлению"),
    ("likes", "По лайкам"),
    ("createdAt", "По новизне"),
    ("views", "По просмотрам"),
    ("alphabetical", "По алфавиту"),
];

const WAMANGA_TYPES: [(&str, &str); 5] = [
    ("manga", "Манга"),
    ("manhwa", "Манхва"),
    ("manhua", "Маньхуа"),
    ("comic", "Комикс"),
    ("manuscript", "Рукопись"),
];

const WAMANGA_STATUSES: [(&str, &str); 7] = [
    ("ongoing", "Онгоинг"),
    ("completed", "Завершено"),
    ("hiatus", "Перерыв"),
    ("cancelled", "Отменено"),
    ("unknown", "Неизвестно"),
    ("abandoned", "Заброшено"),
    ("announced", "Анонсировано"),
];

const WAMANGA_PEGI: [(&str, &str); 5] = [
    ("3+", "3+"),
    ("6+", "6+"),
    ("12+", "12+"),
    ("16+", "16+"),
    ("18+", "18+"),
];

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MangaCatalogFilters {
    pub sort_by: Option<String>,
    pub sort_type: Option<String>,
    pub types: Vec<String>,
    pub statuses: Vec<String>,
    pub scanlate_status: Vec<String>,
    pub genres: Vec<String>,
    pub genres_exclude: Vec<String>,
    pub tags: Vec<String>,
    pub tags_exclude: Vec<String>,
    pub demographics: Vec<String>,
    pub content_ratings: Vec<String>,
    pub translated_languages: Vec<String>,
    pub countries: Vec<String>,
    pub formats: Vec<String>,
    pub year_min: Option<u32>,
    pub year_max: Option<u32>,
    pub chapters_min: Option<u32>,
    pub chapters_max: Option<u32>,
    pub rating_min: Option<f32>,
    pub rating_max: Option<f32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MangaCatalogCapabilities {
    source: MangaSource,
    supports_empty_query: bool,
    supports_random: bool,

    sorts: Vec<MangaSortOption>,
    sort_types: Vec<MangaSortOption>,
    filters: Vec<MangaFilterDefinition>,
}

#[derive(Serialize)]
struct MangaSortOption {
    id: String,
    label: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MangaFilterDefinition {
    key: String,
    label: String,
    kind: String,
    options: Vec<MangaFilterOption>,
}

#[derive(Clone, Serialize)]
struct MangaFilterOption {
    id: String,
    label: String,
}

fn option_id(value: &Value) -> Option<String> {
    match value {
        Value::String(value) => {
            let value = value.trim();
            (!value.is_empty() && value.len() <= MAX_FILTER_VALUE_LEN).then(|| value.to_owned())
        }
        Value::Number(value) => Some(value.to_string()),
        _ => None,
    }
}

fn filter_option(row: &Value) -> Option<MangaFilterOption> {
    let id = option_id(&row["id"]).or_else(|| option_id(&row["value"]))?;
    let label = row["name"]
        .as_str()
        .or_else(|| row["label"].as_str())?
        .trim()
        .to_owned();

    (!label.is_empty()).then_some(MangaFilterOption { id, label })
}

fn options_from_rows(value: &Value) -> Vec<MangaFilterOption> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(filter_option)
        .collect()
}

fn site_tags(value: &Value) -> Vec<MangaFilterOption> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter(|row| {
            row["site_ids"]
                .as_array()
                .is_some_and(|ids| ids.iter().any(|id| id.as_u64() == Some(1)))
                && row["adult"].as_bool() != Some(true)
        })
        .filter_map(filter_option)
        .collect()
}

fn filter(key: &str, label: &str, options: Vec<MangaFilterOption>) -> MangaFilterDefinition {
    MangaFilterDefinition {
        key: key.to_owned(),
        label: label.to_owned(),
        kind: "multi".to_owned(),
        options,
    }
}

fn range_filter(key: &str, label: &str) -> MangaFilterDefinition {
    MangaFilterDefinition {
        key: key.to_owned(),
        label: label.to_owned(),
        kind: "range".to_owned(),
        options: Vec::new(),
    }
}

fn select_filter(key: &str, label: &str, options: Vec<MangaFilterOption>) -> MangaFilterDefinition {
    MangaFilterDefinition {
        key: key.to_owned(),
        label: label.to_owned(),
        kind: "select".to_owned(),
        options,
    }
}

fn sort_options(rows: &[(&str, &str)]) -> Vec<MangaSortOption> {
    rows.iter()
        .map(|(id, label)| MangaSortOption {
            id: (*id).to_owned(),
            label: (*label).to_owned(),
        })
        .collect()
}

fn ranobe_capabilities(constants: &Value) -> MangaCatalogCapabilities {
    let data = &constants["data"];
    let rows = |name: &str| {
        data[name]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|row| {
                row["adult"].as_bool() != Some(true)
                    && row["site_ids"]
                        .as_array()
                        .is_none_or(|ids| ids.iter().any(|id| id.as_u64() == Some(3)))
            })
            .filter_map(filter_option)
            .collect()
    };
    MangaCatalogCapabilities {
        source: MangaSource::RanobeLib,
        supports_empty_query: true,
        supports_random: false,
        sorts: sort_options(&[MANGALIB_SORTS[0], MANGALIB_SORTS[7]]),
        sort_types: sort_options(&SORT_TYPES),
        filters: vec![
            filter("types", "\u{422}\u{438}\u{43f}", rows("types")),
            filter(
                "statuses",
                "\u{421}\u{442}\u{430}\u{442}\u{443}\u{441}",
                rows("status"),
            ),
            filter(
                "genres",
                "\u{416}\u{430}\u{43d}\u{440}\u{44b}",
                rows("genres"),
            ),
        ],
    }
}

async fn ranobe_filters(
    client: &super::sources::SourceClient,
) -> Result<MangaCatalogCapabilities, SourceError> {
    let body = client
        .get(ranobe_request(client, "/constants").query(&[
            ("fields[]", "types"),
            ("fields[]", "status"),
            ("fields[]", "genres"),
        ]))
        .await?;
    Ok(ranobe_capabilities(&body))
}

fn mangalib_capabilities(constants: &Value) -> MangaCatalogCapabilities {
    let data = &constants["data"];
    let genres = options_from_rows(&data["genres"]);
    let tags = site_tags(&data["tags"]);
    MangaCatalogCapabilities {
        source: MangaSource::MangaLib,
        supports_empty_query: true,
        supports_random: true,

        sorts: sort_options(&MANGALIB_SORTS),
        sort_types: sort_options(&SORT_TYPES),
        filters: vec![
            filter("types", "Тип", options_from_rows(&data["types"])),
            filter("statuses", "Статус", options_from_rows(&data["status"])),
            filter(
                "scanlateStatus",
                "Статус перевода",
                options_from_rows(&data["scanlateStatus"]),
            ),
            filter("genres", "Жанры", genres.clone()),
            filter("genresExclude", "Исключить жанры", genres),
            filter("tags", "Теги", tags.clone()),
            filter("tagsExclude", "Исключить теги", tags),
            filter(
                "countries",
                "Страна",
                options_from_rows(&data["mediaCountry"]),
            ),
            filter("formats", "Формат", options_from_rows(&data["format"])),
            range_filter("year", "Год"),
            range_filter("chapters", "Глав"),
            range_filter("rating", "Рейтинг"),
        ],
    }
}

fn dex_tag_options(tags: &Value, group: &str) -> Vec<MangaFilterOption> {
    tags["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|row| row["attributes"]["group"].as_str() == Some(group))
        .filter_map(|row| {
            let id = option_id(&row["id"])?;
            let label = row["attributes"]["name"]["en"].as_str()?.trim();

            (!label.is_empty()).then(|| MangaFilterOption {
                id,
                label: label.to_owned(),
            })
        })
        .collect()
}

fn dex_content_ratings(nsfw: bool, show_rx: bool) -> Vec<MangaFilterOption> {
    MANGADEX_CONTENT_RATINGS
        .iter()
        .filter(|(id, _)| *id != "pornographic" || (nsfw && show_rx))
        .map(|(id, label)| MangaFilterOption {
            id: (*id).to_owned(),
            label: (*label).to_owned(),
        })
        .collect()
}

fn dex_capabilities(tags: &Value, nsfw: bool, show_rx: bool) -> MangaCatalogCapabilities {
    let genres = dex_tag_options(tags, "genre");
    let themes = dex_tag_options(tags, "theme");
    MangaCatalogCapabilities {
        source: MangaSource::MangaDex,
        supports_empty_query: true,
        supports_random: false,

        sorts: sort_options(&MANGADEX_SORTS),
        sort_types: sort_options(&SORT_TYPES),
        filters: vec![
            filter(
                "statuses",
                "Статус",
                options_from_rows_typed(&MANGADEX_STATUSES),
            ),
            filter(
                "demographics",
                "Аудитория",
                options_from_rows_typed(&MANGADEX_DEMOGRAPHICS),
            ),
            filter(
                "countries",
                "Страна оригинала",
                options_from_rows_typed(&MANGADEX_LANGUAGES),
            ),
            filter(
                "contentRatings",
                "Контент",
                dex_content_ratings(nsfw, show_rx),
            ),
            filter("genres", "Жанры", genres.clone()),
            filter("genresExclude", "Исключить жанры", genres),
            filter("tags", "Теги", themes.clone()),
            filter("tagsExclude", "Исключить теги", themes),
            filter("formats", "Формат", dex_tag_options(tags, "format")),
            filter(
                "translatedLanguages",
                "Язык перевода",
                options_from_rows_typed(&MANGADEX_TRANSLATED),
            ),
        ],
    }
}

fn options_from_rows_typed(rows: &[(&str, &str)]) -> Vec<MangaFilterOption> {
    rows.iter()
        .map(|(id, label)| MangaFilterOption {
            id: (*id).to_owned(),
            label: (*label).to_owned(),
        })
        .collect()
}

fn read_filter_block<'a>(script: &'a str, key: &str) -> Option<&'a str> {
    let marker = format!("window.__FILTERS.{key} = ");
    let start = script.find(&marker)? + marker.len();
    let rest = &script[start..];
    let end = rest.find("};")? + 1;

    Some(&rest[..end])
}

fn read_filter_options(script: &str, key: &str) -> Vec<MangaFilterOption> {
    let Some(json) = read_filter_block(script, key) else {
        return Vec::new();
    };
    let Ok(Value::Object(map)) = serde_json::from_str::<Value>(json) else {
        return Vec::new();
    };

    map.into_iter()
        .filter_map(|(id, label)| {
            let id = option_id(&Value::String(id))?;
            let label = label.as_str()?.trim();

            (!label.is_empty()).then(|| MangaFilterOption {
                id,
                label: label.to_owned(),
            })
        })
        .collect()
}

fn read_capabilities(source: MangaSource, script: &str, tags: &Value) -> MangaCatalogCapabilities {
    let genres = read_filter_options(script, "genre");
    let tag_options: Vec<MangaFilterOption> = tags["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let id = option_id(&row["id"])?;
            let label = row["text"].as_str()?.trim();

            (!label.is_empty()).then(|| MangaFilterOption {
                id,
                label: label.to_owned(),
            })
        })
        .collect();
    MangaCatalogCapabilities {
        source,
        supports_empty_query: true,
        supports_random: false,

        sorts: sort_options(&READ_SORTS),
        sort_types: Vec::new(),
        filters: vec![
            filter("types", "Тип", read_filter_options(script, "category")),
            filter(
                "statuses",
                "Статус выпуска",
                read_filter_options(script, "productionStatus"),
            ),
            filter(
                "scanlateStatus",
                "Статус перевода",
                read_filter_options(script, "translationStatus"),
            ),
            filter("genres", "Жанры", genres.clone()),
            filter("genresExclude", "Исключить жанры", genres),
            filter("tags", "Теги", tag_options.clone()),
            filter("tagsExclude", "Исключить теги", tag_options),
            filter(
                "contentRatings",
                "Возрастная рекомендация",
                read_filter_options(script, "limitation"),
            ),
            range_filter("year", "Год"),
        ],
    }
}

fn asura_capabilities(genres: &Value) -> MangaCatalogCapabilities {
    let genres = genres["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let id = option_id(&row["slug"])?;
            let label = row["name"].as_str()?.trim();

            (!label.is_empty()).then(|| MangaFilterOption {
                id,
                label: label.to_owned(),
            })
        })
        .collect();
    MangaCatalogCapabilities {
        source: MangaSource::AsuraScans,
        supports_empty_query: true,
        supports_random: false,

        sorts: sort_options(&ASURA_SORTS),
        sort_types: sort_options(&SORT_TYPES),
        filters: vec![
            select_filter("types", "Тип", options_from_rows_typed(&ASURA_TYPES)),
            select_filter(
                "statuses",
                "Статус",
                options_from_rows_typed(&ASURA_STATUSES),
            ),
            filter("genres", "Жанры", genres),
        ],
    }
}

fn asurascans_my_capabilities(genres: &[(String, String)]) -> MangaCatalogCapabilities {
    MangaCatalogCapabilities {
        source: MangaSource::AsuraScansMy,
        supports_empty_query: true,
        supports_random: false,

        sorts: sort_options(&ASURASCANS_MY_SORTS),
        sort_types: sort_options(&SORT_TYPES),
        filters: vec![
            filter("genres", "Жанры", options_from_pairs(genres)),
            select_filter(
                "statuses",
                "Статус",
                options_from_rows_typed(&ASURASCANS_MY_STATUSES),
            ),
            filter(
                "formats",
                "Формат",
                options_from_rows_typed(&ASURASCANS_MY_FORMATS),
            ),
            select_filter(
                "countries",
                "Страна",
                options_from_rows_typed(&ASURASCANS_MY_COUNTRIES),
            ),
            range_filter("year", "Год"),
            range_filter("chapters", "Глав"),
            range_filter("rating", "Рейтинг"),
        ],
    }
}

fn wamanga_capabilities() -> MangaCatalogCapabilities {
    MangaCatalogCapabilities {
        source: MangaSource::WaManga,
        supports_empty_query: true,
        supports_random: false,

        sorts: sort_options(&WAMANGA_SORTS),
        sort_types: sort_options(&SORT_TYPES),
        filters: vec![
            filter("types", "Тип", options_from_rows_typed(&WAMANGA_TYPES)),
            filter(
                "statuses",
                "Статус",
                options_from_rows_typed(&WAMANGA_STATUSES),
            ),
            filter(
                "scanlateStatus",
                "Статус перевода",
                options_from_rows_typed(&WAMANGA_STATUSES),
            ),
            filter(
                "contentRatings",
                "Возрастное ограничение",
                options_from_rows_typed(&WAMANGA_PEGI),
            ),
            range_filter("year", "Год"),
        ],
    }
}

fn options_from_pairs(rows: &[(String, String)]) -> Vec<MangaFilterOption> {
    rows.iter()
        .map(|(id, label)| MangaFilterOption {
            id: id.clone(),
            label: label.clone(),
        })
        .collect()
}

fn mangapill_capabilities(meta: &mangapill::FilterMeta) -> MangaCatalogCapabilities {
    MangaCatalogCapabilities {
        source: MangaSource::MangaPill,
        supports_empty_query: true,
        supports_random: false,

        sorts: Vec::new(),
        sort_types: Vec::new(),
        filters: vec![
            select_filter(
                "types",
                "Тип (по умолчанию: манга)",
                options_from_pairs(&meta.types),
            ),
            select_filter("statuses", "Статус", options_from_pairs(&meta.statuses)),
            filter("genres", "Жанры", options_from_pairs(&meta.genres)),
        ],
    }
}

fn valid_value(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_FILTER_VALUE_LEN
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn validate_values(values: &[String]) -> Result<(), SourceError> {
    if values.len() > MAX_FILTER_VALUES || !values.iter().all(|value| valid_value(value)) {
        return Err(SourceError::Unsupported);
    }
    Ok(())
}

fn allowed<'a>(value: Option<&str>, rows: &[(&'a str, &'a str)]) -> Result<&'a str, SourceError> {
    let value = value.unwrap_or(rows[0].0);
    rows.iter()
        .find(|(id, _)| *id == value)
        .map(|(id, _)| *id)
        .ok_or(SourceError::Unsupported)
}

fn validate_filters(source: MangaSource, filters: &MangaCatalogFilters) -> Result<(), SourceError> {
    for values in [
        &filters.types,
        &filters.scanlate_status,
        &filters.genres,
        &filters.genres_exclude,
        &filters.tags,
        &filters.tags_exclude,
        &filters.demographics,
        &filters.translated_languages,
        &filters.countries,
        &filters.formats,
    ] {
        validate_values(values)?;
    }
    if source == MangaSource::MangaPill {
        if filters.types.len() > 1
            || filters.statuses.len() > 1
            || filters.statuses.iter().any(|status| {
                !matches!(
                    status.as_str(),
                    "publishing" | "finished" | "on hiatus" | "discontinued" | "not yet published"
                )
            })
        {
            return Err(SourceError::Unsupported);
        }
    } else {
        validate_values(&filters.statuses)?;
    }

    if filters.content_ratings.len() > MAX_FILTER_VALUES
        || filters.content_ratings.iter().any(|rating| match source {
            MangaSource::MangaDex => MANGADEX_CONTENT_RATINGS.iter().all(|(id, _)| id != rating),
            MangaSource::ReadManga | MangaSource::SelfManga => {
                !valid_value(rating) || !rating.bytes().all(|byte| byte.is_ascii_digit())
            }
            MangaSource::WaManga => WAMANGA_PEGI.iter().all(|(id, _)| id != rating),
            _ => true,
        })
    {
        return Err(SourceError::Unsupported);
    }
    let overlaps = |include: &[String], exclude: &[String]| {
        include.iter().any(|value| exclude.contains(value))
    };
    if overlaps(&filters.genres, &filters.genres_exclude)
        || overlaps(&filters.tags, &filters.tags_exclude)
    {
        return Err(SourceError::Unsupported);
    }
    if filters
        .year_min
        .is_some_and(|year| !(1900..=2100).contains(&year))
        || filters
            .year_max
            .is_some_and(|year| !(1900..=2100).contains(&year))
        || filters.chapters_min.is_some_and(|count| count > 100_000)
        || filters.chapters_max.is_some_and(|count| count > 100_000)
        || filters
            .rating_min
            .is_some_and(|rating| !(0.0..=10.0).contains(&rating))
        || filters
            .rating_max
            .is_some_and(|rating| !(0.0..=10.0).contains(&rating))
        || filters
            .year_min
            .zip(filters.year_max)
            .is_some_and(|(min, max)| min > max)
        || filters
            .chapters_min
            .zip(filters.chapters_max)
            .is_some_and(|(min, max)| min > max)
        || filters
            .rating_min
            .zip(filters.rating_max)
            .is_some_and(|(min, max)| min > max)
    {
        return Err(SourceError::Unsupported);
    }
    Ok(())
}

fn push_values(mut request: RequestBuilder, key: &str, values: &[String]) -> RequestBuilder {
    for value in values {
        request = request.query(&[(key, value.as_str())]);
    }
    request
}

fn push_number(
    mut request: RequestBuilder,
    key: &str,
    value: Option<impl ToString>,
) -> RequestBuilder {
    if let Some(value) = value {
        request = request.query(&[(key, value.to_string())]);
    }
    request
}

fn mangalib_catalog_request(
    client: &super::sources::SourceClient,
    domain: MangaLibDomain,
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
) -> Result<RequestBuilder, SourceError> {
    let sort_by = match filters.sort_by.as_deref() {
        Some(RANDOM_SORT) => RANDOM_SORT,
        other => allowed(other, &MANGALIB_SORTS)?,
    };
    let sort_type = allowed(filters.sort_type.as_deref(), &SORT_TYPES)?;
    let mut request = lib_request(client, domain, "")
        .query(&[("site_id[0]", "1")])
        .query(&[("page", page), ("limit", CATALOG_PAGE_SIZE)])
        .query(&[("sort_by", sort_by), ("sort_type", sort_type)]);
    if !query.is_empty() {
        request = request.query(&[("q", query)]);
    }
    request = push_values(request, "types[]", &filters.types);
    request = push_values(request, "status[]", &filters.statuses);
    request = push_values(request, "scanlate_status[]", &filters.scanlate_status);
    request = push_values(request, "genres[]", &filters.genres);
    request = push_values(request, "genres_exclude[]", &filters.genres_exclude);
    request = push_values(request, "tags[]", &filters.tags);
    request = push_values(request, "tags_exclude[]", &filters.tags_exclude);
    request = push_values(request, "country[]", &filters.countries);
    request = push_values(request, "format[]", &filters.formats);
    request = push_number(request, "year_min", filters.year_min);
    request = push_number(request, "year_max", filters.year_max);
    request = push_number(request, "chap_count_min", filters.chapters_min);
    request = push_number(request, "chap_count_max", filters.chapters_max);
    request = push_number(request, "rating_min", filters.rating_min);
    request = push_number(request, "rating_max", filters.rating_max);
    Ok(request)
}

fn dex_catalog_request(
    client: &super::sources::SourceClient,
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
    nsfw: bool,
    show_rx: bool,
) -> Result<RequestBuilder, SourceError> {
    let sort_by = allowed(filters.sort_by.as_deref(), &MANGADEX_SORTS)?;
    let sort_type = allowed(filters.sort_type.as_deref(), &SORT_TYPES)?;
    let offset = (page - 1) * CATALOG_PAGE_SIZE;
    let mut request = client
        .client
        .get(MANGADEX_CATALOG_API)
        .query(&[("limit", CATALOG_PAGE_SIZE), ("offset", offset)])
        .query(&[(format!("order[{sort_by}]").as_str(), sort_type)])
        .query(&[("includes[]", "cover_art")])
        .query(&[("includedTagsMode", "AND"), ("excludedTagsMode", "OR")]);
    if !query.is_empty() {
        request = request.query(&[("title", query)]);
    }
    request = push_values(request, "status[]", &filters.statuses);
    request = push_values(request, "publicationDemographic[]", &filters.demographics);
    request = push_values(request, "originalLanguage[]", &filters.countries);
    request = push_values(
        request,
        "availableTranslatedLanguage[]",
        &filters.translated_languages,
    );
    let requested_ratings: Vec<String> = filters
        .content_ratings
        .iter()
        .filter(|rating| rating.as_str() != "pornographic" || (nsfw && show_rx))
        .cloned()
        .collect();
    if requested_ratings.is_empty() {
        let defaults = ["safe", "suggestive", "erotica"];
        for rating in defaults {
            request = request.query(&[("contentRating[]", rating)]);
        }
        if nsfw && show_rx {
            request = request.query(&[("contentRating[]", "pornographic")]);
        }
    } else {
        request = push_values(request, "contentRating[]", &requested_ratings);
    }
    let mut included = filters.genres.clone();
    included.extend(filters.tags.iter().cloned());
    included.extend(filters.formats.iter().cloned());
    request = push_values(request, "includedTags[]", &included);
    let mut excluded = filters.genres_exclude.clone();
    excluded.extend(filters.tags_exclude.iter().cloned());
    request = push_values(request, "excludedTags[]", &excluded);
    Ok(request)
}

fn read_catalog_request(
    client: &super::sources::SourceClient,
    source: MangaSource,
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
) -> Result<RequestBuilder, SourceError> {
    let hosts = public_sources::grouple(source).ok_or(SourceError::Unsupported)?;
    let sort_by = allowed(filters.sort_by.as_deref(), &READ_SORTS)?;
    let offset = (page - 1) * READ_PAGE_SIZE;
    let mut request = public_sources::request(client, source, hosts.catalog).query(&[
        ("offset", offset.to_string()),
        ("sortType", sort_by.to_owned()),
    ]);
    if !query.is_empty() {
        request = request.query(&[("q", query)]);
    }
    let mut include = filters.genres.clone();
    include.extend(filters.tags.iter().cloned());
    include.extend(filters.types.iter().cloned());
    include.extend(filters.content_ratings.iter().cloned());
    request = push_values(request, "includeElementIds", &include);
    let mut exclude = filters.genres_exclude.clone();
    exclude.extend(filters.tags_exclude.iter().cloned());
    request = push_values(request, "excludeElementIds", &exclude);
    request = push_values(request, "includeProductionStatuses", &filters.statuses);
    request = push_values(
        request,
        "includeTranslationStatuses",
        &filters.scanlate_status,
    );
    if filters.year_min.is_some() || filters.year_max.is_some() {
        request = request.query(&[(
            "years",
            format!(
                "{},{}",
                filters.year_min.unwrap_or(1950),
                filters.year_max.unwrap_or(2027)
            ),
        )]);
    }
    Ok(request)
}

fn asura_catalog_request(
    client: &super::sources::SourceClient,
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
) -> Result<RequestBuilder, SourceError> {
    let sort_by = allowed(filters.sort_by.as_deref(), &ASURA_SORTS)?;
    let sort_type = allowed(filters.sort_type.as_deref(), &SORT_TYPES)?;
    let offset = (page - 1) * CATALOG_PAGE_SIZE;
    let mut request =
        public_sources::request(client, MangaSource::AsuraScans, public_sources::ASURA)
            .query(&[
                ("offset", offset.to_string()),
                ("limit", CATALOG_PAGE_SIZE.to_string()),
            ])
            .query(&[("sort", sort_by), ("order", sort_type)]);
    if !query.is_empty() {
        request = request.query(&[("search", query)]);
    }
    if let Some(status) = filters.statuses.first() {
        request = request.query(&[("status", status.as_str())]);
    }
    if let Some(kind) = filters.types.first() {
        request = request.query(&[("type", kind.as_str())]);
    }
    if !filters.genres.is_empty() {
        request = request.query(&[("genres", filters.genres.join(","))]);
    }
    Ok(request)
}

fn asurascans_my_catalog_request(
    client: &super::sources::SourceClient,
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
) -> Result<RequestBuilder, SourceError> {
    let sort_by = allowed(filters.sort_by.as_deref(), &ASURASCANS_MY_SORTS)?;
    let sort_type = allowed(filters.sort_type.as_deref(), &SORT_TYPES)?;
    let mut request = asurascansmy::api_request(client, "/books").query(&[
        ("page", (page - 1).to_string()),
        ("size", CATALOG_PAGE_SIZE.to_string()),
        ("sort", format!("{sort_by},{sort_type}")),
    ]);
    if !query.is_empty() {
        request = request.query(&[("search", query)]);
    }
    if let Some(status) = filters.statuses.first() {
        let status = asurascansmy::status_api(status).ok_or(SourceError::Unsupported)?;
        request = request.query(&[("status", status)]);
    }
    if let Some(country) = filters.countries.first() {
        let country = asurascansmy::country_api(country).ok_or(SourceError::Unsupported)?;
        request = request.query(&[("country", country)]);
    }
    if !filters.genres.is_empty() {
        request = push_values(request, "labelsInclude", &filters.genres);
        request = request.query(&[("strictLabelEqual", "true")]);
    }
    for format in &filters.formats {
        let format = allowed(Some(format.as_str()), &ASURASCANS_MY_FORMATS)?;
        request = request.query(&[("formats", format)]);
    }
    request = push_number(request, "yearMin", filters.year_min);
    request = push_number(request, "yearMax", filters.year_max);
    request = push_number(request, "chaptersCountMin", filters.chapters_min);
    request = push_number(request, "chaptersCountMax", filters.chapters_max);
    request = push_number(request, "averageRatingMin", filters.rating_min);
    request = push_number(request, "averageRatingMax", filters.rating_max);
    Ok(request)
}

fn wamanga_catalog_request(
    client: &super::sources::SourceClient,
    query: &str,
    page: u32,
    filters: &MangaCatalogFilters,
) -> Result<RequestBuilder, SourceError> {
    let sort_by = allowed(filters.sort_by.as_deref(), &WAMANGA_SORTS)?;
    let sort_type = allowed(filters.sort_type.as_deref(), &SORT_TYPES)?;
    let offset = (page - 1) * CATALOG_PAGE_SIZE;
    let mut request = public_sources::request(
        client,
        MangaSource::WaManga,
        public_sources::WAMANGA_CATALOG,
    )
    .query(&[
        ("limit", (CATALOG_PAGE_SIZE + 1).to_string()),
        ("offset", offset.to_string()),
        ("sortKey", sort_by.to_owned()),
        ("sortDescending", (sort_type == "desc").to_string()),
    ]);
    if !query.is_empty() {
        request = request.query(&[("query", query)]);
    }
    request = push_values(request, "types", &filters.types);
    request = push_values(request, "statuses", &filters.statuses);
    request = push_values(request, "translationStatuses", &filters.scanlate_status);
    request = push_values(request, "pegiRatings", &filters.content_ratings);
    request = push_number(request, "releaseYearFrom", filters.year_min);
    request = push_number(request, "releaseYearTo", filters.year_max);
    Ok(request)
}

fn read_page(body: &Value, cdn: &str, offset: u32) -> Result<MangaSearchPage, SourceError> {
    let rows = body["list"].as_array().ok_or(SourceError::Parse)?;
    let total = body["total"].as_u64().unwrap_or(0);
    Ok(MangaSearchPage {
        items: rows
            .iter()
            .filter_map(|row| public_sources::read_hit(row, cdn))
            .collect(),
        has_next: total > u64::from(offset + READ_PAGE_SIZE),
    })
}

fn asura_page(body: &Value) -> Result<MangaSearchPage, SourceError> {
    let rows = body["data"].as_array().ok_or(SourceError::Parse)?;
    Ok(MangaSearchPage {
        items: rows.iter().filter_map(public_sources::asura_hit).collect(),
        has_next: body["meta"]["has_more"].as_bool().unwrap_or(false),
    })
}

fn wamanga_page(body: &Value, nsfw: bool) -> Result<MangaSearchPage, SourceError> {
    let rows = body.as_array().ok_or(SourceError::Parse)?;
    Ok(MangaSearchPage {
        items: rows
            .iter()
            .take(CATALOG_PAGE_SIZE as usize)
            .filter_map(|row| public_sources::wamanga_hit(row, nsfw))
            .collect(),
        has_next: rows.len() > CATALOG_PAGE_SIZE as usize,
    })
}

#[tauri::command]
pub async fn manga_catalog_filters(
    source: MangaSource,
    proxy_url: Option<String>,
    manga_lib_domain: Option<MangaLibDomain>,
    nsfw: Option<bool>,
    show_rx: Option<bool>,
) -> Result<MangaCatalogCapabilities, SourceError> {
    match source {
        MangaSource::RanobeLib => {
            let client = lib_client(proxy_url.as_deref())?;
            ranobe_filters(&client).await
        }
        MangaSource::MangaLib => {
            let client = lib_client(proxy_url.as_deref())?;
            let body = client
                .get(
                    lib_api_request(
                        &client,
                        manga_lib_domain.unwrap_or_default(),
                        "/api/constants",
                    )
                    .query(&[
                        ("fields[]", "genres"),
                        ("fields[]", "tags"),
                        ("fields[]", "types"),
                        ("fields[]", "status"),
                        ("fields[]", "scanlateStatus"),
                        ("fields[]", "format"),
                        ("fields[]", "mediaCountry"),
                    ]),
                )
                .await?;
            Ok(mangalib_capabilities(&body))
        }
        MangaSource::MangaDex => {
            let client = dex_client(proxy_url.as_deref())?;
            let body = client.get(client.client.get(MANGADEX_TAG_API)).await?;
            Ok(dex_capabilities(
                &body,
                nsfw.unwrap_or(false),
                show_rx.unwrap_or(false),
            ))
        }
        MangaSource::ReadManga | MangaSource::SelfManga => {
            let client = public_sources::client(source, proxy_url.as_deref())?;
            let base = public_sources::grouple(source)
                .ok_or(SourceError::Unsupported)?
                .base;
            let advanced = client
                .text(public_sources::request(
                    &client,
                    source,
                    format!("{base}/list?q="),
                ))
                .await?;
            let tags = client
                .get(public_sources::request(
                    &client,
                    source,
                    format!("{base}/api/catalog/elementsByType?type=40"),
                ))
                .await?;
            Ok(read_capabilities(source, &advanced, &tags))
        }
        MangaSource::AsuraScans => {
            let client = public_sources::client(source, proxy_url.as_deref())?;
            let genres = client
                .get(public_sources::request(
                    &client,
                    source,
                    "https://api.asurascans.com/api/genres",
                ))
                .await?;
            Ok(asura_capabilities(&genres))
        }
        MangaSource::AsuraScansMy => {
            let client = asurascansmy::client(proxy_url.as_deref())?;
            let labels = asurascansmy::labels(&client).await?;
            Ok(asurascans_my_capabilities(&labels))
        }
        MangaSource::WaManga => Ok(wamanga_capabilities()),
        MangaSource::MangaPill => {
            let meta = mangapill::filter_meta(proxy_url.as_deref()).await?;
            Ok(mangapill_capabilities(&meta))
        }
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments, clippy::too_many_lines)]
pub async fn manga_catalog(
    source: MangaSource,
    query: String,
    page: u32,
    filters: MangaCatalogFilters,
    proxy_url: Option<String>,
    manga_lib_domain: Option<MangaLibDomain>,
    nsfw: Option<bool>,
    show_rx: Option<bool>,
) -> Result<MangaSearchPage, SourceError> {
    let query = query.trim();
    if query.len() > MAX_QUERY_LEN || !(1..=1000).contains(&page) {
        return Err(SourceError::Unsupported);
    }
    validate_filters(source, &filters)?;
    let mut result = match source {
        MangaSource::RanobeLib => {
            let client = lib_client(proxy_url.as_deref())?;
            let sort_by = allowed(
                filters.sort_by.as_deref(),
                &[MANGALIB_SORTS[0], MANGALIB_SORTS[7]],
            )?;
            let sort_type = allowed(filters.sort_type.as_deref(), &SORT_TYPES)?;
            let mut request = ranobe_request(&client, "/manga")
                .query(&[
                    ("site_id[0]", "3"),
                    ("sort_by", sort_by),
                    ("sort_type", sort_type),
                ])
                .query(&[("page", page), ("limit", CATALOG_PAGE_SIZE)]);
            if !query.is_empty() {
                request = request.query(&[("q", query)]);
            }
            if [&filters.types, &filters.statuses, &filters.genres]
                .iter()
                .any(|values| !values.is_empty())
            {
                let caps = ranobe_filters(&client).await?;
                for (values, field, parameter) in [
                    (&filters.types, "types", "types[]"),
                    (&filters.statuses, "statuses", "status[]"),
                    (&filters.genres, "genres", "genres[]"),
                ] {
                    let allowed = caps.filters.iter().find(|filter| filter.key == field);
                    if values.iter().any(|value| {
                        allowed.is_none_or(|filter| {
                            !filter.options.iter().any(|option| &option.id == value)
                        })
                    }) {
                        return Err(SourceError::Unsupported);
                    }
                    request = push_values(request, parameter, values);
                }
            }
            parse_search(
                source,
                &client.get(request).await?,
                0,
                CATALOG_PAGE_SIZE,
                nsfw.unwrap_or(false),
                false,
            )?
        }
        MangaSource::ReadManga | MangaSource::SelfManga => {
            let client = public_sources::client(source, proxy_url.as_deref())?;
            let hosts = public_sources::grouple(source).ok_or(SourceError::Unsupported)?;
            let request = read_catalog_request(&client, source, query, page, &filters)?;
            read_page(
                &client.get(request).await?,
                hosts.cdn,
                (page - 1) * READ_PAGE_SIZE,
            )?
        }
        MangaSource::AsuraScans => {
            let client = public_sources::client(source, proxy_url.as_deref())?;
            let request = asura_catalog_request(&client, query, page, &filters)?;
            asura_page(&client.get(request).await?)?
        }
        MangaSource::AsuraScansMy => {
            let client = asurascansmy::client(proxy_url.as_deref())?;
            let request = asurascans_my_catalog_request(&client, query, page, &filters)?;
            asurascansmy::books_page(
                &client,
                request,
                page,
                CATALOG_PAGE_SIZE,
                nsfw.unwrap_or(false),
                show_rx.unwrap_or(false),
            )
            .await?
        }
        MangaSource::WaManga => {
            let client = public_sources::client(source, proxy_url.as_deref())?;
            let request = wamanga_catalog_request(&client, query, page, &filters)?;
            wamanga_page(&client.get(request).await?, nsfw.unwrap_or(false))?
        }
        MangaSource::MangaDex => {
            let client = dex_client(proxy_url.as_deref())?;
            let nsfw = nsfw.unwrap_or(false);
            let show_rx = show_rx.unwrap_or(false);
            let request = dex_catalog_request(&client, query, page, &filters, nsfw, show_rx)?;
            parse_search(
                source,
                &client.get(request).await?,
                (page - 1) * CATALOG_PAGE_SIZE,
                CATALOG_PAGE_SIZE,
                nsfw,
                show_rx,
            )?
        }
        MangaSource::MangaLib => {
            let client = lib_client(proxy_url.as_deref())?;
            let request = mangalib_catalog_request(
                &client,
                manga_lib_domain.unwrap_or_default(),
                query,
                page,
                &filters,
            )?;
            parse_search(
                source,
                &client.get(request).await?,
                (page - 1) * CATALOG_PAGE_SIZE,
                CATALOG_PAGE_SIZE,
                false,
                false,
            )?
        }
        MangaSource::MangaPill => {
            mangapill::catalog(query, page, &filters, proxy_url.as_deref()).await?
        }
    };
    result.has_next &= page < 1000;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::Url;

    fn query_pairs(url: &Url) -> Vec<(String, String)> {
        url.query_pairs()
            .map(|(key, value)| (key.into_owned(), value.into_owned()))
            .collect()
    }

    #[test]
    fn mangalib_catalog_request_maps_every_filter() {
        let client = lib_client(None).expect("MangaLib client");
        let filters = MangaCatalogFilters {
            sort_by: Some("views".to_owned()),
            sort_type: Some("asc".to_owned()),
            types: vec!["1".to_owned()],
            statuses: vec!["2".to_owned()],
            scanlate_status: vec!["3".to_owned()],
            genres: vec!["32".to_owned()],
            genres_exclude: vec!["33".to_owned()],
            tags: vec!["304".to_owned()],
            tags_exclude: vec!["305".to_owned()],
            demographics: vec![],
            content_ratings: vec![],
            translated_languages: vec![],
            countries: vec!["JP".to_owned()],
            formats: vec!["1".to_owned()],
            year_min: Some(2010),
            year_max: Some(2020),
            chapters_min: Some(10),
            chapters_max: Some(500),
            rating_min: Some(7.5),
            rating_max: Some(10.0),
        };
        let request =
            mangalib_catalog_request(&client, MangaLibDomain::Me, "one piece", 2, &filters)
                .expect("catalog request")
                .build()
                .expect("built request");
        let pairs = query_pairs(request.url());
        for expected in [
            ("q", "one piece"),
            ("page", "2"),
            ("limit", "30"),
            ("site_id[0]", "1"),
            ("sort_by", "views"),
            ("sort_type", "asc"),
            ("types[]", "1"),
            ("status[]", "2"),
            ("scanlate_status[]", "3"),
            ("genres[]", "32"),
            ("genres_exclude[]", "33"),
            ("tags[]", "304"),
            ("tags_exclude[]", "305"),
            ("country[]", "JP"),
            ("format[]", "1"),
            ("year_min", "2010"),
            ("year_max", "2020"),
            ("chap_count_min", "10"),
            ("chap_count_max", "500"),
            ("rating_min", "7.5"),
            ("rating_max", "10"),
        ] {
            assert!(
                pairs
                    .iter()
                    .any(|(key, value)| key == expected.0 && value == expected.1),
                "missing {expected:?} in {pairs:?}"
            );
        }
    }

    #[test]
    fn mangalib_catalog_accepts_random_sort_only_for_the_dice() {
        let client = lib_client(None).expect("MangaLib client");
        let filters = MangaCatalogFilters {
            sort_by: Some("random_order".to_owned()),
            ..MangaCatalogFilters::default()
        };
        let request = mangalib_catalog_request(&client, MangaLibDomain::Me, "", 1, &filters)
            .expect("random catalog request")
            .build()
            .expect("built request");
        let pairs = query_pairs(request.url());
        assert!(pairs
            .iter()
            .any(|(key, value)| key == "sort_by" && value == "random_order"));
        assert!(!mangalib_capabilities(&serde_json::json!({ "data": {} }))
            .sorts
            .iter()
            .any(|sort| sort.id == "random_order"));
    }

    #[test]
    fn mangadex_capabilities_group_tags_and_gate_rx() {
        let tags = serde_json::json!({
            "data": [
                { "id": "391b0423-d847-456f-aff0-8b0cfc03066b", "attributes": { "name": { "en": "Action" }, "group": "genre" } },
                { "id": "07251805-a27e-4d59-b488-f0bfbec15168", "attributes": { "name": { "en": "Thriller" }, "group": "genre" } },
                { "id": "b11fda93-8f1d-4bef-b2ed-88aa6cf38f47", "attributes": { "name": { "en": "Isekai" }, "group": "theme" } },
                { "id": "0234a31e-a729-4e28-9d87-3d0c281c0d70", "attributes": { "name": { "en": "Oneshot" }, "group": "format" } }
            ]
        });
        let caps = dex_capabilities(&tags, false, false);
        assert!(!caps.supports_random);
        let genres = caps
            .filters
            .iter()
            .find(|filter| filter.key == "genres")
            .expect("genres");
        assert_eq!(genres.options.len(), 2);
        let themes = caps
            .filters
            .iter()
            .find(|filter| filter.key == "tags")
            .expect("tags");
        assert_eq!(themes.options[0].label, "Isekai");
        let ratings = caps
            .filters
            .iter()
            .find(|filter| filter.key == "contentRatings")
            .expect("ratings");
        assert!(!ratings
            .options
            .iter()
            .any(|option| option.id == "pornographic"));
        let rx = dex_capabilities(&tags, true, true);
        let rx_ratings = rx
            .filters
            .iter()
            .find(|filter| filter.key == "contentRatings")
            .expect("rx ratings");
        assert!(rx_ratings
            .options
            .iter()
            .any(|option| option.id == "pornographic"));
    }

    #[test]
    fn mangadex_catalog_request_maps_filters_and_keeps_rx_gated() {
        let client = dex_client(None).expect("MangaDex client");
        let filters = MangaCatalogFilters {
            sort_by: Some("followedCount".to_owned()),
            sort_type: Some("desc".to_owned()),
            statuses: vec!["ongoing".to_owned()],
            demographics: vec!["seinen".to_owned()],
            countries: vec!["ko".to_owned()],
            content_ratings: vec!["safe".to_owned(), "pornographic".to_owned()],
            genres: vec!["391b0423-d847-456f-aff0-8b0cfc03066b".to_owned()],
            genres_exclude: vec!["07251805-a27e-4d59-b488-f0bfbec15168".to_owned()],
            tags: vec!["b11fda93-8f1d-4bef-b2ed-88aa6cf38f47".to_owned()],
            formats: vec!["0234a31e-a729-4e28-9d87-3d0c281c0d70".to_owned()],
            translated_languages: vec!["ru".to_owned()],
            ..MangaCatalogFilters::default()
        };
        let request = dex_catalog_request(&client, "one piece", 2, &filters, false, false)
            .expect("dex catalog request")
            .build()
            .expect("built request");
        let pairs = query_pairs(request.url());
        for expected in [
            ("limit", "30"),
            ("offset", "30"),
            ("order[followedCount]", "desc"),
            ("title", "one piece"),
            ("status[]", "ongoing"),
            ("publicationDemographic[]", "seinen"),
            ("originalLanguage[]", "ko"),
            ("availableTranslatedLanguage[]", "ru"),
            ("contentRating[]", "safe"),
            ("includedTagsMode", "AND"),
            ("excludedTagsMode", "OR"),
            ("includedTags[]", "391b0423-d847-456f-aff0-8b0cfc03066b"),
            ("excludedTags[]", "07251805-a27e-4d59-b488-f0bfbec15168"),
        ] {
            assert!(
                pairs
                    .iter()
                    .any(|(key, value)| key == expected.0 && value == expected.1),
                "missing {expected:?} in {pairs:?}"
            );
        }
        assert!(!pairs
            .iter()
            .any(|(key, value)| key == "contentRating[]" && value == "pornographic"));
        let rx_request = dex_catalog_request(&client, "", 1, &filters, true, true)
            .expect("rx catalog request")
            .build()
            .expect("built request");
        let rx_pairs = query_pairs(rx_request.url());
        assert!(rx_pairs
            .iter()
            .any(|(key, value)| key == "contentRating[]" && value == "pornographic"));
        assert!(!rx_pairs.iter().any(|(key, _)| key == "title"));
    }

    #[test]
    fn read_catalog_capabilities_parse_the_advanced_script() {
        let script = r#"window.__FILTERS = {};
      window.__FILTERS.sortType = {"RATING":"по популярности"};
      window.__FILTERS.category = {"9451":"Манга"};
      window.__FILTERS.productionStatus = {"PROGRESS":"Продолжается"};
      window.__FILTERS.translationStatus = {"FINISHED":"Завершён"};
      window.__FILTERS.genre = {"2155":"Боевик"};
      window.__FILTERS.limitation = {"6180":"G"};
"#;
        let tags = serde_json::json!({ "results": [{ "id": "9504", "text": "BLGL" }] });
        let caps = read_capabilities(MangaSource::ReadManga, script, &tags);
        assert_eq!(caps.source.id(), "readmanga");
        let genres = caps
            .filters
            .iter()
            .find(|filter| filter.key == "genres")
            .expect("genres");
        assert_eq!(genres.options[0].label, "Боевик");
        let tag_filter = caps
            .filters
            .iter()
            .find(|filter| filter.key == "tags")
            .expect("tags");
        assert_eq!(tag_filter.options[0].id, "9504");
        assert!(caps.sorts.iter().any(|sort| sort.id == "RATING"));
        assert!(!caps.supports_random);
    }

    #[test]
    fn read_catalog_request_maps_elements_statuses_and_years() {
        let client =
            public_sources::client(MangaSource::ReadManga, None).expect("ReadManga client");
        let filters = MangaCatalogFilters {
            sort_by: Some("DATE_UPDATE".to_owned()),
            types: vec!["9451".to_owned()],
            statuses: vec!["PROGRESS".to_owned()],
            scanlate_status: vec!["FINISHED".to_owned()],
            genres: vec!["2155".to_owned()],
            genres_exclude: vec!["2156".to_owned()],
            tags: vec!["9504".to_owned()],
            content_ratings: vec!["6180".to_owned()],
            year_min: Some(2000),
            year_max: Some(2020),
            ..MangaCatalogFilters::default()
        };
        let request = read_catalog_request(&client, MangaSource::ReadManga, "yotsuba", 2, &filters)
            .expect("read catalog")
            .build()
            .expect("built request");
        let pairs = query_pairs(request.url());
        for expected in [
            ("offset", "50"),
            ("sortType", "DATE_UPDATE"),
            ("q", "yotsuba"),
            ("includeElementIds", "2155"),
            ("includeElementIds", "9504"),
            ("includeElementIds", "9451"),
            ("includeElementIds", "6180"),
            ("excludeElementIds", "2156"),
            ("includeProductionStatuses", "PROGRESS"),
            ("includeTranslationStatuses", "FINISHED"),
            ("years", "2000,2020"),
        ] {
            assert!(
                pairs
                    .iter()
                    .any(|(key, value)| key == expected.0 && value == expected.1),
                "missing {expected:?} in {pairs:?}"
            );
        }
    }

    #[test]
    fn asura_catalog_maps_genres_and_single_selects() {
        let client = public_sources::client(MangaSource::AsuraScans, None).expect("Asura client");
        let genres = serde_json::json!({
            "data": [
                { "id": 1, "name": "Action", "slug": "action" },
                { "id": 4, "name": "Adventure", "slug": "adventure" }
            ]
        });
        let caps = asura_capabilities(&genres);
        let genres_filter = caps
            .filters
            .iter()
            .find(|filter| filter.key == "genres")
            .expect("genres");
        assert_eq!(genres_filter.options.len(), 2);
        assert!(caps
            .filters
            .iter()
            .any(|filter| filter.key == "statuses" && filter.kind == "select"));

        let filters = MangaCatalogFilters {
            sort_by: Some("popular".to_owned()),
            sort_type: Some("asc".to_owned()),
            statuses: vec!["completed".to_owned()],
            types: vec!["manhwa".to_owned()],
            genres: vec!["action".to_owned(), "adventure".to_owned()],
            ..MangaCatalogFilters::default()
        };
        let request = asura_catalog_request(&client, "solo", 2, &filters)
            .expect("asura catalog")
            .build()
            .expect("built request");
        let pairs = query_pairs(request.url());
        for expected in [
            ("offset", "30"),
            ("limit", "30"),
            ("sort", "popular"),
            ("order", "asc"),
            ("search", "solo"),
            ("status", "completed"),
            ("type", "manhwa"),
            ("genres", "action,adventure"),
        ] {
            assert!(
                pairs
                    .iter()
                    .any(|(key, value)| key == expected.0 && value == expected.1),
                "missing {expected:?} in {pairs:?}"
            );
        }
    }

    #[test]
    fn asurascans_my_catalog_maps_sort_genres_formats_and_ranges() {
        let client = asurascansmy::client(None).expect("AsuraScans (my) client");
        let labels = vec![
            ("action".to_owned(), "Action".to_owned()),
            ("fantasy".to_owned(), "Fantasy".to_owned()),
        ];
        let caps = asurascans_my_capabilities(&labels);
        assert!(caps.supports_empty_query);
        for key in [
            "genres",
            "statuses",
            "formats",
            "countries",
            "chapters",
            "rating",
        ] {
            assert!(caps.filters.iter().any(|filter| filter.key == key));
        }
        assert!(caps.sorts.iter().any(|sort| sort.id == "updatedAt"));
        let genres = caps
            .filters
            .iter()
            .find(|filter| filter.key == "genres")
            .expect("genres filter");
        assert_eq!(genres.options.len(), 2);
        let filters = MangaCatalogFilters {
            sort_by: Some("updatedAt".to_owned()),
            sort_type: Some("asc".to_owned()),
            statuses: vec!["completed".to_owned()],
            countries: vec!["korea".to_owned()],
            genres: vec!["action".to_owned(), "fantasy".to_owned()],
            formats: vec!["WEBTOON".to_owned(), "COLORED".to_owned()],
            year_min: Some(2020),
            year_max: Some(2026),
            chapters_min: Some(10),
            chapters_max: Some(300),
            rating_min: Some(8.0),
            rating_max: Some(9.5),
            ..MangaCatalogFilters::default()
        };
        let request = asurascans_my_catalog_request(&client, "solo", 2, &filters)
            .expect("catalog request")
            .build()
            .expect("built request");
        let pairs = query_pairs(request.url());
        for expected in [
            ("page", "1"),
            ("size", "30"),
            ("sort", "updatedAt,asc"),
            ("search", "solo"),
            ("status", "DONE"),
            ("country", "KOREA"),
            ("labelsInclude", "action"),
            ("labelsInclude", "fantasy"),
            ("strictLabelEqual", "true"),
            ("formats", "WEBTOON"),
            ("formats", "COLORED"),
            ("yearMin", "2020"),
            ("yearMax", "2026"),
            ("chaptersCountMin", "10"),
            ("chaptersCountMax", "300"),
            ("averageRatingMin", "8"),
            ("averageRatingMax", "9.5"),
        ] {
            assert!(
                pairs
                    .iter()
                    .any(|(key, value)| key == expected.0 && value == expected.1),
                "missing {expected:?} in {pairs:?}"
            );
        }
        let bad = MangaCatalogFilters {
            statuses: vec!["axed".to_owned()],
            ..MangaCatalogFilters::default()
        };
        assert!(asurascans_my_catalog_request(&client, "", 1, &bad).is_err());
        let bad_format = MangaCatalogFilters {
            formats: vec!["MANGA".to_owned()],
            ..MangaCatalogFilters::default()
        };
        assert!(asurascans_my_catalog_request(&client, "", 1, &bad_format).is_err());
    }

    #[tokio::test]
    #[ignore = "live AsuraScans (my) labels, formats and sorted catalog filters"]
    async fn live_asurascans_my_catalog_filters() {
        let caps = manga_catalog_filters(
            MangaSource::AsuraScansMy,
            None,
            None,
            Some(false),
            Some(false),
        )
        .await
        .expect("AsuraScans (my) filters");
        let genres = caps
            .filters
            .iter()
            .find(|filter| filter.key == "genres")
            .expect("genres filter");
        assert!(genres.options.len() > 50);
        assert!(genres.options.iter().any(|option| option.id == "action"));
        assert!(genres.options.iter().any(|option| option.id == "fantasy"));
        assert!(caps.filters.iter().any(|filter| filter.key == "formats"));
        assert!(caps.filters.iter().any(|filter| filter.key == "rating"));
        assert!(caps.sorts.iter().any(|sort| sort.id == "updatedAt"));

        let filters = MangaCatalogFilters {
            sort_by: Some("updatedAt".to_owned()),
            genres: vec!["action".to_owned(), "fantasy".to_owned()],
            formats: vec!["WEBTOON".to_owned()],
            rating_min: Some(8.0),
            ..MangaCatalogFilters::default()
        };
        let page = manga_catalog(
            MangaSource::AsuraScansMy,
            String::new(),
            1,
            filters,
            None,
            None,
            Some(false),
            Some(false),
        )
        .await
        .expect("filtered catalog");
        assert!(!page.items.is_empty());
    }

    #[test]
    fn wamanga_catalog_maps_repeated_filters_and_direction() {
        let client = public_sources::client(MangaSource::WaManga, None).expect("WaManga client");
        let filters = MangaCatalogFilters {
            sort_by: Some("views".to_owned()),
            sort_type: Some("asc".to_owned()),
            types: vec!["manga".to_owned(), "manhwa".to_owned()],
            statuses: vec!["ongoing".to_owned()],
            scanlate_status: vec!["completed".to_owned()],
            content_ratings: vec!["16+".to_owned()],
            year_min: Some(2010),
            year_max: Some(2020),
            ..MangaCatalogFilters::default()
        };
        let request = wamanga_catalog_request(&client, "blue", 2, &filters)
            .expect("wamanga catalog")
            .build()
            .expect("built request");
        let pairs = query_pairs(request.url());
        for expected in [
            ("limit", "31"),
            ("offset", "30"),
            ("sortKey", "views"),
            ("sortDescending", "false"),
            ("query", "blue"),
            ("types", "manga"),
            ("types", "manhwa"),
            ("statuses", "ongoing"),
            ("translationStatuses", "completed"),
            ("pegiRatings", "16+"),
            ("releaseYearFrom", "2010"),
            ("releaseYearTo", "2020"),
        ] {
            assert!(
                pairs
                    .iter()
                    .any(|(key, value)| key == expected.0 && value == expected.1),
                "missing {expected:?} in {pairs:?}"
            );
        }
    }

    #[test]
    fn mangadex_catalog_rejects_unknown_content_rating() {
        let filters = MangaCatalogFilters {
            content_ratings: vec!["nsfw".to_owned()],
            ..MangaCatalogFilters::default()
        };
        assert!(matches!(
            validate_filters(MangaSource::MangaDex, &filters),
            Err(SourceError::Unsupported)
        ));
    }

    #[test]
    fn catalog_validation_accepts_provider_age_ids_and_mangapill_statuses() {
        for (source, rating) in [
            (MangaSource::WaManga, "16+"),
            (MangaSource::ReadManga, "6180"),
            (MangaSource::SelfManga, "6180"),
        ] {
            let filters = MangaCatalogFilters {
                content_ratings: vec![rating.to_owned()],
                ..MangaCatalogFilters::default()
            };
            assert!(
                validate_filters(source, &filters).is_ok(),
                "{}: {rating}",
                source.id()
            );
            assert!(validate_filters(MangaSource::MangaDex, &filters).is_err());
        }

        for (status, valid) in [
            ("on hiatus", true),
            ("not yet published", true),
            ("on hiatus&status=finished", false),
        ] {
            let filters = MangaCatalogFilters {
                statuses: vec![status.to_owned()],
                ..MangaCatalogFilters::default()
            };
            assert_eq!(
                validate_filters(MangaSource::MangaPill, &filters).is_ok(),
                valid
            );
        }
    }

    #[test]
    fn wamanga_uses_the_extra_row_only_to_detect_another_page() {
        let rows: Vec<_> = (0..=CATALOG_PAGE_SIZE)
            .map(|index| {
                serde_json::json!({
                    "id": index.to_string(),
                    "title": format!("Title {index}"),
                    "isAdult": index == 0,
                })
            })
            .collect();
        let first = wamanga_page(&serde_json::json!(rows), false).expect("first page");
        let second = wamanga_page(&serde_json::json!([rows[30]]), false).expect("second page");

        assert!(first.has_next);
        assert_eq!(first.items.len(), 29);
        assert_eq!(first.items.last().map(|hit| hit.id.as_str()), Some("29"));
        assert_eq!(second.items.first().map(|hit| hit.id.as_str()), Some("30"));
        assert!(!second.has_next);
    }

    #[test]
    fn mangalib_catalog_rejects_unknown_sort_and_bad_ranges() {
        let client = lib_client(None).expect("MangaLib client");
        let bad_sort = MangaCatalogFilters {
            sort_by: Some("drop table".to_owned()),
            ..MangaCatalogFilters::default()
        };
        assert!(matches!(
            mangalib_catalog_request(&client, MangaLibDomain::Me, "", 1, &bad_sort),
            Err(SourceError::Unsupported)
        ));
        let bad_range = MangaCatalogFilters {
            year_min: Some(2020),
            year_max: Some(2010),
            ..MangaCatalogFilters::default()
        };
        assert!(matches!(
            validate_filters(MangaSource::MangaLib, &bad_range),
            Err(SourceError::Unsupported)
        ));
    }

    #[test]
    fn mangalib_capabilities_reads_options_from_constants() {
        let constants = serde_json::json!({
            "data": {
                "genres": [{ "id": 32, "name": "Драма" }],
                "tags": [
                    { "id": 304, "name": "Реализм", "site_ids": [1], "adult": false },
                    { "id": 900, "name": "Только для другого сайта", "site_ids": [4], "adult": false },
                    { "id": 901, "name": "18+ тег", "site_ids": [1], "adult": true }
                ],
                "types": [{ "id": 1, "name": "Манга" }],
                "status": [{ "id": 2, "name": "Завершён" }],
                "scanlateStatus": [{ "id": 2, "name": "Завершён" }],
                "format": [{ "id": 1, "name": "4-кома (ёнкома)" }],
                "mediaCountry": [{ "id": "JP", "name": "Япония" }]
            }
        });
        let capabilities = mangalib_capabilities(&constants);
        assert!(capabilities.supports_empty_query);
        assert_eq!(capabilities.sorts.len(), MANGALIB_SORTS.len());
        let genres = capabilities
            .filters
            .iter()
            .find(|filter| filter.key == "genres")
            .expect("genres filter");
        assert_eq!(genres.options[0].id, "32");
        assert_eq!(genres.options[0].label, "Драма");
        assert!(capabilities
            .filters
            .iter()
            .any(|filter| filter.key == "genresExclude"));
        let tags = capabilities
            .filters
            .iter()
            .find(|filter| filter.key == "tags")
            .expect("tags filter");
        assert_eq!(tags.options.len(), 1);
        assert_eq!(tags.options[0].id, "304");
        assert!(capabilities
            .filters
            .iter()
            .any(|filter| filter.key == "tagsExclude"));
        assert!(capabilities
            .filters
            .iter()
            .any(|filter| filter.key == "year" && filter.kind == "range"));
    }

    #[test]
    fn mangalib_catalog_rejects_overlapping_include_and_exclude() {
        let overlap = MangaCatalogFilters {
            genres: vec!["32".to_owned()],
            genres_exclude: vec!["32".to_owned()],
            ..MangaCatalogFilters::default()
        };
        assert!(matches!(
            validate_filters(MangaSource::MangaLib, &overlap),
            Err(SourceError::Unsupported)
        ));
        let tags_overlap = MangaCatalogFilters {
            tags: vec!["304".to_owned()],
            tags_exclude: vec!["304".to_owned()],
            ..MangaCatalogFilters::default()
        };
        assert!(matches!(
            validate_filters(MangaSource::MangaLib, &tags_overlap),
            Err(SourceError::Unsupported)
        ));
    }

    #[test]
    fn mangalib_catalog_filters_deserialize_from_frontend_payload() {
        let filters: MangaCatalogFilters = serde_json::from_value(serde_json::json!({
            "sortBy": "views",
            "sortType": "asc",
            "genres": ["32"],
            "genresExclude": ["33"],
            "tags": ["304"],
            "tagsExclude": ["305"],
            "scanlateStatus": ["2"],
            "yearMin": 2010,
            "ratingMax": 9.5
        }))
        .expect("frontend filters");

        assert_eq!(filters.sort_by.as_deref(), Some("views"));
        assert_eq!(filters.sort_type.as_deref(), Some("asc"));
        assert_eq!(filters.genres, ["32"]);
        assert_eq!(filters.genres_exclude, ["33"]);
        assert_eq!(filters.tags, ["304"]);
        assert_eq!(filters.tags_exclude, ["305"]);
        assert_eq!(filters.scanlate_status, ["2"]);
        assert_eq!(filters.statuses.len(), 0);
        assert_eq!(filters.countries.len(), 0);
        assert_eq!(filters.year_min, Some(2010));
        assert_eq!(filters.year_max, None);
        assert_eq!(filters.rating_max, Some(9.5));
    }

    #[test]
    fn mangalib_capabilities_serialize_with_camel_case_keys() {
        let capabilities = mangalib_capabilities(&serde_json::json!({ "data": {} }));
        let json = serde_json::to_value(&capabilities).expect("capabilities JSON");

        assert_eq!(json["supportsEmptyQuery"], true);
        assert_eq!(json["sortTypes"][0]["id"], "desc");
        assert!(json["filters"][0]["options"].is_array());
        assert_eq!(json["filters"][0]["kind"], "multi");
    }

    #[test]
    fn mangalib_catalog_parses_live_fixture_pagination() {
        let body: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/manga/lib-search.json"))
                .expect("MangaLib JSON");
        let page = parse_search(
            MangaSource::MangaLib,
            &body,
            0,
            CATALOG_PAGE_SIZE,
            false,
            false,
        )
        .expect("catalog page");
        assert!(!page.items.is_empty());
        assert!(page.has_next);
    }

    #[tokio::test]
    #[ignore = "live browse, filter metadata and pagination for the additional catalogs"]
    async fn live_additional_catalogs_browse_and_filter() {
        let probes = [
            (MangaSource::MangaDex, "statuses", "ongoing"),
            (MangaSource::ReadManga, "genres", ""),
            (MangaSource::SelfManga, "genres", ""),
            (MangaSource::AsuraScans, "statuses", "ongoing"),
            (MangaSource::WaManga, "contentRatings", "16+"),
            (MangaSource::AsuraScansMy, "statuses", "ongoing"),
            (MangaSource::MangaPill, "statuses", "on hiatus"),
        ];
        let failures: Vec<_> =
            futures::future::join_all(probes.map(|(source, key, id)| async move {
                let check = async {
                    let metadata =
                        manga_catalog_filters(source, None, None, Some(false), Some(false))
                            .await
                            .map_err(|error| format!("metadata: {error:?}"))?;
                    let option = metadata
                        .filters
                        .iter()
                        .find(|filter| filter.key == key)
                        .and_then(|filter| {
                            filter
                                .options
                                .iter()
                                .find(|option| id.is_empty() || option.id == id)
                        })
                        .ok_or_else(|| format!("missing {key} option {id:?}"))?;
                    let mut filters = MangaCatalogFilters::default();
                    match key {
                        "statuses" => filters.statuses.push(option.id.clone()),
                        "genres" => filters.genres.push(option.id.clone()),
                        "contentRatings" => filters.content_ratings.push(option.id.clone()),
                        _ => unreachable!(),
                    }

                    for page in [1, 2] {
                        let result = manga_catalog(
                            source,
                            String::new(),
                            page,
                            MangaCatalogFilters::default(),
                            None,
                            None,
                            Some(false),
                            Some(false),
                        )
                        .await
                        .map_err(|error| format!("page {page}: {error:?}"))?;
                        if result.items.is_empty() {
                            return Err(format!("page {page}: no results"));
                        }
                    }

                    let filtered = manga_catalog(
                        source,
                        String::new(),
                        1,
                        filters,
                        None,
                        None,
                        Some(false),
                        Some(false),
                    )
                    .await
                    .map_err(|error| format!("filtered page: {error:?}"))?;
                    if filtered.items.is_empty() {
                        return Err(format!("no results for {key}={}", option.id));
                    }
                    Ok(())
                }
                .await;
                match check {
                    Ok(()) => {
                        println!(
                            "{}: browse, pagination and {key} filter passed",
                            source.id()
                        );
                        None
                    }
                    Err(error) => Some(format!("{}: {error}", source.id())),
                }
            }))
            .await
            .into_iter()
            .flatten()
            .collect();
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }
}
