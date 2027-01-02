use crate::text::{digits_in_range, eq_ic, is_ascii_digits, is_js_space, parse_digits, split_ws};
use crate::tokens::{roman_season, KNOWN_ARCS, SEARCH_ALIASES};
use crate::types::{ClassifiedToken, MediaTokenKind};

pub(crate) fn drop_trailing_single(words: &mut Vec<String>) {
    let Some(tail) = words.last() else {
        return;
    };
    let bytes = tail.as_bytes();
    if bytes.len() == 1 && bytes[0].is_ascii_uppercase() {
        let keep = tail.eq_ignore_ascii_case("v")
            || tail.eq_ignore_ascii_case("i")
            || tail.eq_ignore_ascii_case("x");
        if !keep {
            words.pop();
        }
    }
}

pub(crate) fn drop_season_descriptors(words: &[String]) -> Vec<String> {
    let mut out = Vec::with_capacity(words.len());
    let mut index = 0usize;
    while index < words.len() {
        let word = words.get(index).map(String::as_str).unwrap_or("");
        let next = words.get(index + 1).map(String::as_str).unwrap_or("");
        let after = words.get(index + 2).map(String::as_str).unwrap_or("");
        if eq_ic(word, "the") && eq_ic(next, "final") && eq_ic(after, "season") {
            index += 3;
            continue;
        }
        if eq_ic(word, "final") && eq_ic(next, "season") {
            index += 2;
            continue;
        }
        out.push(word.to_string());
        index += 1;
    }
    out
}

pub(crate) fn match_known_arc(words: &[String]) -> Option<(Vec<String>, String)> {
    let lower: Vec<String> = words.iter().map(|word| word.to_lowercase()).collect();
    for arc in KNOWN_ARCS {
        let arc_lower = arc.to_lowercase().replace('-', " ");
        let arc_words: Vec<&str> = arc_lower.split(' ').collect();
        if arc_words.len() > words.len() {
            continue;
        }
        let tail_start = lower.len() - arc_words.len();
        let tail = lower[tail_start..].join(" ");
        if tail == arc_words.join(" ") {
            return Some((words[..tail_start].to_vec(), (*arc).to_string()));
        }
    }
    None
}

pub(crate) struct FallbackOptions {
    pub season: Option<u32>,
    pub year: Option<u32>,
    pub has_tech: bool,
    pub has_movie_root: bool,
    pub dir_has_title: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum FallbackDecision {
    Episode(u32),
    Title(u32),
    Sequel(u32),
}

pub(crate) fn decide_fallback_episode(
    token_value: &str,
    stem: &str,
    opts: &FallbackOptions,
) -> FallbackDecision {
    let value = parse_digits(token_value);
    if opts.year.is_some() && opts.has_movie_root {
        return FallbackDecision::Title(value);
    }
    if has_dash_before(stem, token_value) || opts.season.is_some() {
        return FallbackDecision::Episode(value);
    }
    if opts.has_tech && value <= 3 && !opts.dir_has_title {
        return FallbackDecision::Sequel(value);
    }
    FallbackDecision::Episode(value)
}

fn has_dash_before(stem: &str, token_value: &str) -> bool {
    let stem_bytes = stem.as_bytes();
    let token_bytes = token_value.as_bytes();
    if token_bytes.is_empty() {
        return false;
    }
    for index in 0..stem_bytes.len() {
        if stem_bytes[index] != b'-' {
            continue;
        }
        let mut cursor = index + 1;
        while cursor < stem_bytes.len() {
            let ch = stem[cursor..].chars().next().unwrap_or('\0');
            if is_js_space(ch) {
                cursor += ch.len_utf8();
            } else {
                break;
            }
        }
        if !stem_bytes[cursor..].starts_with(token_bytes) {
            continue;
        }
        let mut after = cursor + token_bytes.len();
        while after < stem_bytes.len() {
            let ch = stem[after..].chars().next().unwrap_or('\0');
            if is_js_space(ch) {
                after += ch.len_utf8();
            } else {
                break;
            }
        }
        if after == stem_bytes.len() || matches!(stem_bytes[after], b'[' | b'(') {
            return true;
        }
    }
    false
}

pub(crate) fn assemble_title_words(
    tokens: &[ClassifiedToken],
    consumed: &[bool],
    tags: &mut Vec<String>,
    extras: &[String],
) -> Vec<String> {
    let mut words: Vec<String> = extras.to_vec();
    for (index, token) in tokens.iter().enumerate() {
        if token.kind == MediaTokenKind::Type
            && token.value.to_ascii_lowercase().contains("gekijouban")
        {
            words.push(token.value.clone());
            continue;
        }
        if token.kind == MediaTokenKind::Episode
            && !consumed.get(index).copied().unwrap_or(false)
            && digits_in_range(&token.value, 1, 4)
        {
            words.push(token.value.clone());
            continue;
        }
        if token.kind != MediaTokenKind::Title || consumed.get(index).copied().unwrap_or(false) {
            continue;
        }
        if token.value.to_lowercase() == "upscaled" {
            tags.push(token.value.clone());
            continue;
        }
        let next = tokens.get(index + 1);
        if token.value.to_lowercase() == "by"
            && next.is_some_and(|next| {
                matches!(next.kind, MediaTokenKind::Group | MediaTokenKind::Studio)
            })
        {
            continue;
        }
        words.push(token.value.clone());
    }
    words
}

fn season_ordinal(season: u32) -> &'static str {
    match season {
        2 => "nd",
        3 => "rd",
        _ => "th",
    }
}

pub(crate) fn has_cyrillic(text: &str) -> bool {
    text.chars()
        .any(|ch| ('\u{0400}'..='\u{04ff}').contains(&ch))
}

pub(crate) fn alias_search_title(title: &str) -> Option<&'static str> {
    let lower = title.to_lowercase();
    for (from, to) in SEARCH_ALIASES {
        if from.to_lowercase() == lower {
            return Some(to);
        }
    }
    None
}

pub(crate) fn finalize_search_title(
    title: &str,
    arc: Option<&str>,
    prefix: Option<&str>,
    season: Option<u32>,
) -> String {
    if let Some(arc) = arc.filter(|value| !value.is_empty()) {
        return format!("{title}: {arc}");
    }
    if let Some(prefix) = prefix.filter(|value| !value.is_empty()) {
        return format!("{prefix}: {title}");
    }
    if let Some(aliased) = alias_search_title(title) {
        return aliased.to_string();
    }
    if let Some(season) = season.filter(|season| *season > 1) {
        let parts = split_ws(title);
        let tail = parts.last().copied().unwrap_or("").to_lowercase();
        let tail_season = roman_season(&tail).or_else(|| {
            if is_ascii_digits(&tail) {
                Some(parse_digits(&tail))
            } else {
                None
            }
        });
        if tail_season == Some(season) {
            return title.to_string();
        }
        return format!("{title} {season}{} Season", season_ordinal(season));
    }
    title.to_string()
}

pub(crate) struct EpTitleHit {
    pub title: Option<String>,
    pub ignored: Vec<String>,
}

fn js_at(tokens: &[ClassifiedToken], index: i32) -> Option<&ClassifiedToken> {
    if index >= 0 {
        tokens.get(index as usize)
    } else {
        let resolved = tokens.len() as i64 + i64::from(index);
        if resolved < 0 {
            None
        } else {
            tokens.get(resolved as usize)
        }
    }
}

pub(crate) fn extract_ep_title(
    tokens: &[ClassifiedToken],
    atom_index: i32,
    consumed: &mut [bool],
    fallback_index: i32,
) -> EpTitleHit {
    if atom_index < 0 && fallback_index < 0 {
        return EpTitleHit {
            title: None,
            ignored: Vec::new(),
        };
    }
    let fallback_token = js_at(tokens, fallback_index);
    if fallback_token.is_none_or(|token| digits_in_range(&token.value, 1, 4)) {
        return EpTitleHit {
            title: None,
            ignored: Vec::new(),
        };
    }
    let start = if atom_index >= 0 {
        atom_index as usize
    } else {
        fallback_index as usize
    };
    let mut words: Vec<String> = Vec::new();
    let mut ignored: Vec<String> = Vec::new();
    let mut end = start + 1;
    for index in start + 1..tokens.len() {
        let token = &tokens[index];
        if token.kind == MediaTokenKind::Title {
            if token.value.to_lowercase() == "upscaled" {
                ignored.push(token.value.clone());
                end = index + 1;
                continue;
            }
            words.push(token.value.clone());
            end = index + 1;
            continue;
        }
        let condition3 = token.kind == MediaTokenKind::Year
            && token.value.len() == 4
            && token.value.bytes().all(|byte| byte.is_ascii_digit())
            && tokens.get(index + 1).is_some_and(|next| {
                matches!(next.kind, MediaTokenKind::Service | MediaTokenKind::Source)
            });
        if condition3 {
            words.push(token.value.clone());
            end = index + 1;
            consumed[index] = true;
            continue;
        }
        break;
    }
    if words.is_empty() {
        return EpTitleHit {
            title: None,
            ignored,
        };
    }
    for slot in consumed.iter_mut().take(end).skip(start + 1) {
        *slot = true;
    }
    EpTitleHit {
        title: Some(words.join(" ")),
        ignored,
    }
}

pub(crate) fn absorb_consumed(into: &mut [bool], from: &[bool]) {
    for (index, flag) in from.iter().enumerate() {
        if *flag {
            if let Some(slot) = into.get_mut(index) {
                *slot = true;
            }
        }
    }
}

pub(crate) fn absorb_strings(into: &mut Vec<String>, from: &[String]) {
    for value in from {
        if !into.iter().any(|existing| existing == value) {
            into.push(value.clone());
        }
    }
}
