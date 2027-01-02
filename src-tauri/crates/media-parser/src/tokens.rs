pub const AUDIO_EXTS: &[&str] = &["mka", "opus", "flac"];
pub const AUDIO_TERMS: &[&str] = &["aac", "flac", "ac3", "dts", "ddp", "eac3", "thd"];
pub const EDITION_TAGS: &[&str] = &["unrated", "dc"];
pub const IGNORE_SUFFIXES: &[&str] = &["upscaled"];
pub const KNOWN_ARCS: &[&str] = &[
    "Hashira Geiko-hen",
    "Katanakaji no Sato-hen",
    "Mugen Ressha-hen",
    "Yuukaku-hen",
    "Sei Oukoku-hen",
    "Kanketsu-hen",
];
pub const KNOWN_ARC_KEYS: &[(&str, &str)] = &[
    ("hashira geiko hen", "Hashira Geiko-hen"),
    ("katanakaji no sato hen", "Katanakaji no Sato-hen"),
    ("mugen ressha hen", "Mugen Ressha-hen"),
    ("yuukaku hen", "Yuukaku-hen"),
    ("sei oukoku hen", "Sei Oukoku-hen"),
    ("kanketsu hen", "Kanketsu-hen"),
];
pub const LANGS: &[&str] = &["rus", "eng", "jpn", "ukr", "chi"];
pub const LANG_ALIASES_LOWER: &[(&str, &str)] = &[
    ("ru", "rus"),
    ("rus", "rus"),
    ("en", "eng"),
    ("eng", "eng"),
    ("jp", "jpn"),
    ("jpn", "jpn"),
    ("jap", "jpn"),
    ("ukr", "ukr"),
    ("chi", "chi"),
    ("por", "por"),
    ("spa", "spa"),
    ("ara", "ara"),
    ("fre", "fre"),
    ("fra", "fre"),
    ("ger", "ger"),
    ("deu", "ger"),
    ("ita", "ita"),
];
pub const RELEASE_GROUPS: &[&str] = &[
    "subsplease",
    "erai-raws",
    "vcb-studio",
    "budlightsubs",
    "subsplus+",
    "moozzi2",
    "sofcj-raws",
    "zagzad",
    "nekomoe kissaten",
    "sweetsub",
    "kawaiika-raws",
    "anidub",
    "ymdr",
    "viphd",
    "mald",
    "dragsterps",
    "kagura",
    "salender-raws",
    "anti-raws",
    "rgzsrutracker",
    "jaskier",
    "seein",
    "aktep",
    "hqclub",
    "hdclub",
    "toonshub",
    "delia_eniahd",
    "viethd",
    "rhs",
    "pk",
    "tvshows",
    "mustadio",
    "sofcj",
];
pub const SEARCH_ALIASES: &[(&str, &str)] = &[
    ("Bounen no Xamdou", "Bounen no Zamned"),
    ("Grandmaster of Demonic Cultivation", "Mo Dao Zu Shi"),
    (
        "Re Zero kara Hajimeru Isekai Seikatsu III",
        "Re:Zero kara Hajimeru Isekai Seikatsu",
    ),
];
pub const SERVICE_ALIASES_LOWER: &[(&str, &str)] = &[("nfx", "NF"), ("netflix", "NF")];
pub const STREAM_SERVICES: &[&str] = &["CR", "AMZN", "DSNP", "HMAX", "KP", "NF"];
pub const STREAM_SERVICES_LOWER: &[&str] = &["cr", "amzn", "dsnp", "hmax", "kp", "nf"];
pub const SOURCES: &[&str] = &[
    "bdrip", "web-dl", "webrip", "bluray", "bdremux", "remux", "remux", "web", "bd",
];
pub const VIDEO_CODECS: &[&str] = &["x264", "x265", "h.264", "h264", "hevc", "avc", "xvid"];
pub const SUB_FORMATS: &[&str] = &["ass", "srt", "ssa", "sub"];
pub const SUB_VARIANTS: &[&str] = &["gb", "big5", "chs", "cht"];
pub const TRACK_STUDIOS: &[&str] = &[
    "anilibria",
    "alexfilm",
    "studioband",
    "tvshows",
    "sb",
    "ks",
    "cr",
    "alisma",
    "2nd division",
    "yss",
];
pub const TYPE_MARKERS: &[&str] = &["tv", "movie", "gekijouban"];
pub const VIDEO_EXTS: &[&str] = &["mkv", "mp4", "avi"];
pub const SUBTITLE_EXTS: &[&str] = &["ass", "srt", "ssa", "sub"];
pub const KNOWN_EXTS: &[&str] = &[
    "mkv", "mp4", "avi", "ass", "srt", "ssa", "sub", "mka", "opus", "flac",
];

pub fn canonical_service(value: &str) -> Option<&'static str> {
    let lower = value.to_ascii_lowercase();
    for code in STREAM_SERVICES {
        if code.eq_ignore_ascii_case(&lower) {
            return Some(code);
        }
    }
    for (alias, canonical) in SERVICE_ALIASES_LOWER {
        if *alias == lower {
            return Some(*canonical);
        }
    }
    None
}

pub fn canonical_lang(value: &str) -> Option<&'static str> {
    let cleaned = strip_counted_lang_prefix(value);
    if cleaned.is_ascii() {
        for (alias, canonical) in LANG_ALIASES_LOWER {
            if cleaned.eq_ignore_ascii_case(alias) {
                return Some(*canonical);
            }
        }
        for lang in LANGS {
            if cleaned.eq_ignore_ascii_case(lang) {
                return Some(*lang);
            }
        }
        if let Some((first, rest)) = cleaned.split_once('-') {
            if (2..=3).contains(&first.len())
                && first.bytes().all(|byte| byte.is_ascii_alphabetic())
                && rest.len() == 2
                && rest.bytes().all(|byte| byte.is_ascii_alphabetic())
            {
                return canonical_lang(first);
            }
        }
        return None;
    }
    let lower = cleaned.to_lowercase();
    for (alias, canonical) in LANG_ALIASES_LOWER {
        if *alias == lower {
            return Some(*canonical);
        }
    }
    if LANGS.contains(&lower.as_str()) {
        return Some(match lower.as_str() {
            "rus" => "rus",
            "eng" => "eng",
            "jpn" => "jpn",
            "ukr" => "ukr",
            "chi" => "chi",
            _ => unreachable!(),
        });
    }
    if let Some((first, _)) = lower.split_once('-') {
        if (2..=3).contains(&first.len())
            && first.bytes().all(|b| b.is_ascii_lowercase())
            && lower.len() >= first.len() + 3
            && lower[first.len() + 1..].len() == 2
            && lower[first.len() + 1..]
                .bytes()
                .all(|b| b.is_ascii_lowercase())
        {
            return canonical_lang(first);
        }
    }
    None
}

fn strip_counted_lang_prefix(value: &str) -> &str {
    let bytes = value.as_bytes();
    let mut index = 0;
    while index < bytes.len() && bytes[index].is_ascii_digit() {
        index += 1;
    }
    if index > 0 && index < bytes.len() && (bytes[index] == b'x' || bytes[index] == b'X') {
        return &value[index + 1..];
    }
    value
}

pub fn canonical_arc(arc: &str) -> String {
    let lower = arc.to_lowercase().replace('-', " ");
    let mut key = String::with_capacity(lower.len());
    let mut in_space = true;
    for ch in lower.chars() {
        if crate::text::is_js_space(ch) {
            if !in_space {
                key.push(' ');
                in_space = true;
            }
        } else {
            key.push(ch);
            in_space = false;
        }
    }
    while key.ends_with(' ') {
        key.pop();
    }
    for (known_key, canonical) in KNOWN_ARC_KEYS {
        if *known_key == key {
            return (*canonical).to_string();
        }
    }
    arc.to_string()
}

pub fn known_arc_for_key(key: &str) -> Option<&'static str> {
    KNOWN_ARC_KEYS
        .iter()
        .find(|(known_key, _)| *known_key == key)
        .map(|(_, canonical)| *canonical)
}

pub fn roman_season(tail_lower: &str) -> Option<u32> {
    Some(match tail_lower {
        "ii" => 2,
        "iii" => 3,
        "iv" => 4,
        "v" => 5,
        "vi" => 6,
        "vii" => 7,
        "viii" => 8,
        "ix" => 9,
        "x" => 10,
        "xi" => 11,
        "xii" => 12,
        _ => return None,
    })
}
