use crate::text::{
    concat_with_sep_eq_ic, digits_in_range, js_trim, lower_for_classify, parse_digits,
};
use crate::tokenize::NameToken;
use crate::tokens::{
    canonical_lang, canonical_service, AUDIO_TERMS, EDITION_TAGS, LANGS, LANG_ALIASES_LOWER,
    RELEASE_GROUPS, SERVICE_ALIASES_LOWER, SOURCES, STREAM_SERVICES_LOWER, SUB_FORMATS,
    SUB_VARIANTS, TRACK_STUDIOS, TYPE_MARKERS, VIDEO_CODECS,
};
use crate::types::{ClassifiedToken, FieldBag, MediaTokenEnclosed, MediaTokenKind};

fn in_list(list: &[&str], value: &str) -> bool {
    list.contains(&value)
}

pub fn classify_token_value(value: &str, enclosed: MediaTokenEnclosed) -> MediaTokenKind {
    let trimmed = js_trim(value);
    let lower_text = lower_for_classify(trimmed);
    let lower = lower_text.as_str();

    if in_list(RELEASE_GROUPS, lower) {
        return MediaTokenKind::Group;
    }
    if in_list(STREAM_SERVICES_LOWER, lower)
        || SERVICE_ALIASES_LOWER
            .iter()
            .any(|(alias, _)| *alias == lower)
    {
        return MediaTokenKind::Service;
    }
    if in_list(TRACK_STUDIOS, lower) {
        return MediaTokenKind::Studio;
    }
    if in_list(SOURCES, lower) {
        return MediaTokenKind::Source;
    }
    if in_list(VIDEO_CODECS, lower) {
        return MediaTokenKind::Codec;
    }
    if in_list(AUDIO_TERMS, lower) {
        return MediaTokenKind::Audio;
    }
    if is_lang_lower(lower) {
        return MediaTokenKind::Lang;
    }
    if matches!(lower, "dub" | "mvo" | "vo") {
        return MediaTokenKind::Dub;
    }
    if in_list(SUB_FORMATS, lower) || in_list(SUB_VARIANTS, lower) || is_multi_subs(lower) {
        return MediaTokenKind::Subs;
    }
    if in_list(TYPE_MARKERS, lower) {
        return MediaTokenKind::Type;
    }
    if is_special_value(lower) {
        return MediaTokenKind::Special;
    }
    if contains_season_episode(trimmed) {
        return MediaTokenKind::SeasonEpisode;
    }
    if is_season_or_ordinal(lower) {
        return MediaTokenKind::Season;
    }
    if is_part_value(lower) {
        return MediaTokenKind::Part;
    }
    if is_episode_value(trimmed, lower) {
        return MediaTokenKind::Episode;
    }
    if is_resolution_value(lower) || is_dimension_value(lower) {
        return MediaTokenKind::Resolution;
    }
    if is_depth_value(lower) {
        return MediaTokenKind::Depth;
    }
    if is_year_value(lower) {
        return MediaTokenKind::Year;
    }
    if enclosed != MediaTokenEnclosed::Plain && crc_test(trimmed) {
        return MediaTokenKind::Crc;
    }
    if is_counted_lang(trimmed) {
        return MediaTokenKind::Lang;
    }
    if lower.starts_with("ddp") || lower.starts_with("eac3") {
        return MediaTokenKind::Audio;
    }
    if in_list(EDITION_TAGS, lower) {
        return MediaTokenKind::Tag;
    }
    if digits_in_range(trimmed, 1, 3) {
        return MediaTokenKind::Episode;
    }
    if enclosed == MediaTokenEnclosed::Plain {
        MediaTokenKind::Title
    } else {
        MediaTokenKind::Unknown
    }
}

fn is_lang_lower(lower: &str) -> bool {
    if in_list(LANGS, lower) {
        return true;
    }
    if LANG_ALIASES_LOWER.iter().any(|(alias, _)| *alias == lower) {
        return true;
    }
    is_lang_region_pair(lower)
}

fn is_lang_region_pair(lower: &str) -> bool {
    let bytes = lower.as_bytes();
    let (first_len, second) = match bytes.len() {
        5 if bytes.get(2) == Some(&b'-') => (2, &bytes[3..]),
        6 if bytes.get(3) == Some(&b'-') => (3, &bytes[4..]),
        _ => return false,
    };
    if !bytes[..first_len]
        .iter()
        .all(|byte| byte.is_ascii_lowercase())
        || !second.iter().all(|byte| byte.is_ascii_lowercase())
    {
        return false;
    }
    canonical_lang(&lower[..first_len]).is_some()
}

fn is_multi_subs(lower: &str) -> bool {
    if matches!(lower, "multisub" | "multisubs") {
        return true;
    }
    let Some(rest) = lower.strip_prefix("multiple") else {
        return false;
    };
    let trimmed = rest.trim_start_matches([' ', '_', '-']);
    if trimmed.len() == rest.len() || trimmed.is_empty() {
        return false;
    }
    matches!(trimmed, "subtitle" | "subtitles")
}

fn is_special_value(lower: &str) -> bool {
    const PREFIXES: [&str; 7] = ["ncop", "nced", "op", "ed", "ova", "ona", "sp"];
    for prefix in PREFIXES {
        if let Some(rest) = lower.strip_prefix(prefix) {
            if rest.bytes().all(|byte| byte.is_ascii_digit()) {
                return true;
            }
        }
    }
    false
}

fn contains_season_episode(value: &str) -> bool {
    let bytes = value.as_bytes();
    let mut index = 0usize;
    while index + 3 < bytes.len() {
        if bytes[index] == b's' || bytes[index] == b'S' {
            for digits1 in 1..=2usize {
                let e_index = index + 1 + digits1;
                if e_index >= bytes.len() {
                    continue;
                }
                if !bytes[index + 1..e_index]
                    .iter()
                    .all(|byte| byte.is_ascii_digit())
                {
                    break;
                }
                if (bytes[e_index] == b'e' || bytes[e_index] == b'E')
                    && e_index + 1 < bytes.len()
                    && bytes[e_index + 1].is_ascii_digit()
                {
                    return true;
                }
            }
        }
        index += 1;
    }
    false
}

fn is_season_or_ordinal(lower: &str) -> bool {
    if lower == "season" {
        return true;
    }
    if let Some(rest) = lower.strip_prefix('s') {
        if !rest.is_empty() && rest.bytes().all(|byte| byte.is_ascii_digit()) {
            return true;
        }
    }
    let bytes = lower.as_bytes();
    if bytes.len() >= 3 {
        let suffix = &bytes[bytes.len() - 2..];
        if suffix == b"st" || suffix == b"nd" || suffix == b"rd" || suffix == b"th" {
            let digits = &bytes[..bytes.len() - 2];
            if !digits.is_empty() && digits.iter().all(|byte| byte.is_ascii_digit()) {
                return true;
            }
        }
    }
    false
}

fn is_part_value(lower: &str) -> bool {
    if matches!(lower, "part" | "cour") {
        return true;
    }
    let Some(rest) = lower.strip_prefix('p') else {
        return false;
    };
    let rest = rest.strip_prefix("art").unwrap_or(rest);
    !rest.is_empty() && rest.bytes().all(|byte| byte.is_ascii_digit())
}

fn is_episode_value(trimmed: &str, lower: &str) -> bool {
    if let Some(rest) = lower.strip_prefix('e') {
        if !rest.is_empty() && rest.bytes().all(|byte| byte.is_ascii_digit()) {
            return true;
        }
    }
    if find_of_total(trimmed).is_some() {
        return true;
    }
    is_range_value(trimmed)
}

fn is_range_value(value: &str) -> bool {
    let mut split: Option<(usize, usize)> = None;
    for (index, ch) in value.char_indices() {
        if matches!(ch, '-' | '~' | '～' | '〜') {
            if split.is_some() {
                return false;
            }
            split = Some((index, ch.len_utf8()));
        }
    }
    let Some((index, width)) = split else {
        return false;
    };
    digits_in_range(&value[..index], 1, 4) && digits_in_range(&value[index + width..], 1, 4)
}

pub(crate) fn find_of_total(value: &str) -> Option<(u32, u32)> {
    let bytes = value.as_bytes();
    for start in 0..bytes.len() {
        if !bytes[start].is_ascii_digit() {
            continue;
        }
        let mut digits1 = 0usize;
        while digits1 < 4
            && start + digits1 < bytes.len()
            && bytes[start + digits1].is_ascii_digit()
        {
            digits1 += 1;
        }
        for len1 in 1..=digits1 {
            let after_first = start + len1;
            if after_first + 4 > bytes.len() {
                continue;
            }
            if bytes[after_first] != b'_' {
                continue;
            }
            if !bytes[after_first + 1].eq_ignore_ascii_case(&b'o')
                || !bytes[after_first + 2].eq_ignore_ascii_case(&b'f')
                || bytes[after_first + 3] != b'_'
            {
                continue;
            }
            let second_start = after_first + 4;
            let mut digits2 = 0usize;
            while digits2 < 4
                && second_start + digits2 < bytes.len()
                && bytes[second_start + digits2].is_ascii_digit()
            {
                digits2 += 1;
            }
            if digits2 == 0 {
                continue;
            }
            return Some((
                parse_digits(&value[start..start + len1]),
                parse_digits(&value[second_start..second_start + digits2]),
            ));
        }
    }
    None
}

fn is_resolution_value(lower: &str) -> bool {
    let bytes = lower.as_bytes();
    if !(bytes.len() == 4 || bytes.len() == 5) {
        return false;
    }
    let last = bytes[bytes.len() - 1];
    if !matches!(last, b'p' | b'i' | b'x') {
        return false;
    }
    bytes[..bytes.len() - 1]
        .iter()
        .all(|byte| byte.is_ascii_digit())
}

fn is_dimension_value(lower: &str) -> bool {
    let bytes = lower.as_bytes();
    let mut x_index: Option<usize> = None;
    for (index, byte) in bytes.iter().enumerate() {
        if *byte == b'x' {
            if x_index.is_some() {
                return false;
            }
            x_index = Some(index);
        }
    }
    let Some(x_index) = x_index else {
        return false;
    };
    digits_in_range(&lower[..x_index], 3, 4) && digits_in_range(&lower[x_index + 1..], 3, 4)
}

fn is_depth_value(lower: &str) -> bool {
    if let Some(rest) = lower.strip_prefix("ma") {
        return matches!(rest, "10p" | "12p");
    }
    if matches!(lower, "10p" | "12p") {
        return true;
    }
    matches!(
        lower,
        "10bit" | "10bits" | "10b" | "12bit" | "12bits" | "12b"
    )
}

fn is_year_value(lower: &str) -> bool {
    lower.len() == 4
        && lower.bytes().all(|byte| byte.is_ascii_digit())
        && (lower.starts_with("19") || lower.starts_with("20"))
}

fn crc_test(value: &str) -> bool {
    let bytes = value.as_bytes();
    let is_hex = |byte: u8| byte.is_ascii_hexdigit();
    if bytes.len() >= 8
        && bytes[..8].iter().all(|byte| is_hex(*byte))
        && (bytes.len() == 8 || bytes[8] == b']')
    {
        return true;
    }
    for index in 0..bytes.len() {
        if bytes[index] != b'[' {
            continue;
        }
        let start = index + 1;
        let end = start + 8;
        if end <= bytes.len()
            && bytes[start..end].iter().all(|byte| is_hex(*byte))
            && (end == bytes.len() || bytes[end] == b']')
        {
            return true;
        }
    }
    false
}

fn is_counted_lang(value: &str) -> bool {
    let bytes = value.as_bytes();
    let mut index = 0usize;
    while index < bytes.len() && bytes[index].is_ascii_digit() {
        index += 1;
    }
    if index == 0 || index >= bytes.len() {
        return false;
    }
    if bytes[index] != b'x' && bytes[index] != b'X' {
        return false;
    }
    index += 1;
    if index == bytes.len() {
        return false;
    }
    bytes[index..].iter().all(|byte| byte.is_ascii_alphabetic())
}

fn is_url(value: &str) -> bool {
    let Some(dot) = value.rfind('.') else {
        return false;
    };
    let suffix = &value[dot + 1..];
    if !["org", "com", "net", "ru", "to", "si", "info"]
        .iter()
        .any(|known| suffix.eq_ignore_ascii_case(known))
    {
        return false;
    }
    let mut domain = &value[..dot];
    if domain.len() >= 4 && domain[..4].eq_ignore_ascii_case("www.") {
        domain = &domain[4..];
    }
    if domain.is_empty() {
        return false;
    }
    domain
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn expand_enclosed(token: NameToken) -> Vec<ClassifiedToken> {
    let whole = classify_token_value(&token.value, token.enclosed);
    if whole != MediaTokenKind::Unknown {
        return vec![ClassifiedToken {
            value: token.value,
            enclosed: token.enclosed,
            kind: whole,
            bracket_group: None,
        }];
    }
    if is_url(&token.value) {
        return vec![ClassifiedToken {
            value: token.value,
            enclosed: token.enclosed,
            kind: MediaTokenKind::Tag,
            bracket_group: None,
        }];
    }
    let mut fragments: Vec<String> = Vec::new();
    for amp_part in token.value.split('&') {
        let part = js_trim(amp_part);
        if part.is_empty() {
            continue;
        }
        if classify_token_value(part, token.enclosed) != MediaTokenKind::Unknown {
            fragments.push(part.to_string());
        } else {
            split_inner(part, &mut fragments);
        }
    }
    if fragments.len() <= 1 {
        return vec![ClassifiedToken {
            value: token.value,
            enclosed: token.enclosed,
            kind: whole,
            bracket_group: None,
        }];
    }
    fragments
        .into_iter()
        .map(|fragment| {
            let kind = classify_token_value(&fragment, MediaTokenEnclosed::Plain);
            ClassifiedToken {
                value: fragment,
                enclosed: MediaTokenEnclosed::Plain,
                kind,
                bracket_group: None,
            }
        })
        .collect()
}

fn split_inner(value: &str, out: &mut Vec<String>) {
    let bytes = value.as_bytes();
    let mut start = 0usize;
    let mut index = 0usize;
    let is_sep = |byte: u8| {
        matches!(
            byte,
            b' ' | b'_' | b'.' | b',' | b';' | b'(' | b')' | b'+' | b'-'
        )
    };
    while index < bytes.len() {
        if is_sep(bytes[index]) {
            if start < index {
                out.push(value[start..index].to_string());
            }
            index += 1;
            while index < bytes.len() && is_sep(bytes[index]) {
                index += 1;
            }
            start = index;
        } else {
            index += 1;
        }
    }
    if start < bytes.len() {
        out.push(value[start..].to_string());
    }
}

fn pair_join(current: &str, next: &str) -> Option<(&'static str, MediaTokenKind)> {
    if concat_with_sep_eq_ic(current, next, Some(b'-'), "web-dl")
        || concat_with_sep_eq_ic(current, next, None, "web-dl")
        || concat_with_sep_eq_ic(current, next, Some(b'_'), "web-dl")
    {
        return Some(("WEB-DL", MediaTokenKind::Source));
    }
    if concat_with_sep_eq_ic(current, next, Some(b'-'), "h264")
        || concat_with_sep_eq_ic(current, next, None, "h264")
        || concat_with_sep_eq_ic(current, next, Some(b'_'), "h264")
    {
        return Some(("H.264", MediaTokenKind::Codec));
    }
    if concat_with_sep_eq_ic(current, next, Some(b'-'), "bdremux")
        || concat_with_sep_eq_ic(current, next, None, "bdremux")
        || concat_with_sep_eq_ic(current, next, Some(b'_'), "bdremux")
    {
        return Some(("BDRemux", MediaTokenKind::Source));
    }
    if concat_with_sep_eq_ic(current, next, Some(b'_'), "delia_eniahd")
        || concat_with_sep_eq_ic(current, next, Some(b'-'), "delia_eniahd")
        || concat_with_sep_eq_ic(current, next, None, "delia_eniahd")
    {
        return Some(("Delia_EniaHD", MediaTokenKind::Group));
    }
    None
}

fn version_head(value: &str) -> bool {
    let bytes = value.as_bytes();
    let rest = if bytes.len() >= 3 && bytes[..3].eq_ignore_ascii_case(b"ddp") {
        &value[3..]
    } else if bytes.len() >= 4 && bytes[..4].eq_ignore_ascii_case(b"eac3") {
        &value[4..]
    } else {
        return false;
    };
    !rest.is_empty() && rest.bytes().all(|byte| byte.is_ascii_digit())
}

fn merge_pairs(tokens: Vec<ClassifiedToken>) -> Vec<ClassifiedToken> {
    let mut merged = Vec::with_capacity(tokens.len());
    let mut iter = tokens.into_iter().peekable();
    while let Some(current) = iter.next() {
        if let Some(next) = iter.peek() {
            if let Some((value, kind)) = pair_join(&current.value, &next.value) {
                merged.push(ClassifiedToken {
                    value: value.to_string(),
                    enclosed: current.enclosed,
                    kind,
                    bracket_group: None,
                });
                let _ = iter.next();
                continue;
            }
            if version_head(&current.value) && digits_in_range(&next.value, 1, 2) {
                let value = format!("{}.{}", current.value, next.value);
                let enclosed = current.enclosed;
                merged.push(ClassifiedToken {
                    value,
                    enclosed,
                    kind: MediaTokenKind::Audio,
                    bracket_group: None,
                });
                let _ = iter.next();
                continue;
            }
        }
        merged.push(current);
    }
    merged
}

fn resolve_bare_resolutions(tokens: &mut [ClassifiedToken]) {
    let mut tech_groups: Vec<u32> = Vec::new();
    for token in tokens.iter() {
        if let Some(group) = token.bracket_group {
            if matches!(
                token.kind,
                MediaTokenKind::Source
                    | MediaTokenKind::Service
                    | MediaTokenKind::Codec
                    | MediaTokenKind::Audio
                    | MediaTokenKind::Resolution
                    | MediaTokenKind::Depth
                    | MediaTokenKind::Lang
                    | MediaTokenKind::Group
                    | MediaTokenKind::Studio
                    | MediaTokenKind::Crc
                    | MediaTokenKind::Year
            ) && !tech_groups.contains(&group)
            {
                tech_groups.push(group);
            }
        }
    }
    for token in tokens.iter_mut() {
        if token.kind == MediaTokenKind::Title
            && token
                .bracket_group
                .is_some_and(|group| tech_groups.contains(&group))
            && matches!(token.value.as_str(), "480" | "720" | "1080" | "2160")
        {
            token.kind = MediaTokenKind::Resolution;
        }
    }
}

fn promote_long_episode_tokens(tokens: &mut [ClassifiedToken]) {
    let mut seen_episode = false;
    let length = tokens.len();
    for index in 0..length {
        if matches!(
            tokens[index].kind,
            MediaTokenKind::Episode | MediaTokenKind::SeasonEpisode
        ) {
            seen_episode = true;
        }
        let condition = !seen_episode
            && tokens[index].kind == MediaTokenKind::Title
            && tokens[index].enclosed == MediaTokenEnclosed::Plain
            && tokens[index].value.len() == 4
            && tokens[index]
                .value
                .bytes()
                .all(|byte| byte.is_ascii_digit())
            && tokens[index + 1..].iter().any(|next| {
                next.bracket_group.is_some()
                    || matches!(
                        next.kind,
                        MediaTokenKind::Resolution | MediaTokenKind::Source | MediaTokenKind::Codec
                    )
            });
        if condition {
            tokens[index].kind = MediaTokenKind::Episode;
            seen_episode = true;
        }
    }
}

pub(crate) fn classify_media_tokens(tokens: Vec<NameToken>) -> Vec<ClassifiedToken> {
    let mut flat: Vec<ClassifiedToken> = Vec::with_capacity(tokens.len());
    let mut group = 0u32;
    for token in tokens {
        if token.enclosed == MediaTokenEnclosed::Plain {
            let kind = classify_token_value(&token.value, token.enclosed);
            flat.push(ClassifiedToken {
                value: token.value,
                enclosed: token.enclosed,
                kind,
                bracket_group: None,
            });
        } else {
            group += 1;
            let mut expanded = expand_enclosed(token);
            for item in &mut expanded {
                item.bracket_group = Some(group);
            }
            flat.extend(expanded);
        }
    }
    let mut merged = merge_pairs(flat);
    resolve_bare_resolutions(&mut merged);
    promote_long_episode_tokens(&mut merged);
    merged
}

pub(crate) fn collect_fields(tokens: &[ClassifiedToken], consumed: &mut [bool]) -> FieldBag {
    let mut bag = FieldBag::default();
    for (index, token) in tokens.iter().enumerate() {
        if consumed.get(index).copied().unwrap_or(false) {
            continue;
        }
        let mut matched = true;
        match token.kind {
            MediaTokenKind::Group | MediaTokenKind::Studio => {
                if !bag.groups.iter().any(|group| group == &token.value) {
                    bag.groups.push(token.value.clone());
                }
            }
            MediaTokenKind::Service => {
                if bag.service.is_none() {
                    bag.service = Some(
                        canonical_service(&token.value)
                            .map(str::to_string)
                            .unwrap_or_else(|| token.value.clone()),
                    );
                }
            }
            MediaTokenKind::Source => {
                if bag.source.is_none() {
                    bag.source = Some(token.value.clone());
                }
            }
            MediaTokenKind::Codec => {
                if bag.codec.is_none() {
                    bag.codec = Some(token.value.clone());
                }
            }
            MediaTokenKind::Resolution => {
                if bag.resolution.is_none() {
                    bag.resolution = Some(token.value.clone());
                }
            }
            MediaTokenKind::Depth => {
                if bag.depth.is_none() {
                    bag.depth = Some(token.value.clone());
                }
            }
            MediaTokenKind::Audio => {
                if bag.audio.is_none() {
                    bag.audio = Some(token.value.clone());
                }
            }
            MediaTokenKind::Subs => {
                let lower = token.value.to_lowercase();
                if in_list(SUB_FORMATS, &lower) {
                    bag.subs.push(lower);
                } else if bag.sub_variant.is_none() {
                    bag.sub_variant = Some(token.value.clone());
                }
            }
            MediaTokenKind::Dub => {
                bag.dub = true;
            }
            MediaTokenKind::Crc => {
                if bag.crc.is_none() {
                    bag.crc = Some(token.value.clone());
                }
            }
            MediaTokenKind::Year => {
                if bag.year.is_none() {
                    bag.year = Some(parse_digits(js_trim(&token.value)));
                }
            }
            MediaTokenKind::Tag => {
                bag.tags.push(token.value.clone());
            }
            MediaTokenKind::Lang => {
                if let Some(lang) = canonical_lang(&token.value) {
                    if !bag.langs.iter().any(|item| item == lang) {
                        bag.langs.push(lang.to_string());
                    }
                }
            }
            MediaTokenKind::Type => {
                if bag.type_.is_none() {
                    bag.type_ = Some(token.value.clone());
                }
            }
            MediaTokenKind::Special => {
                if bag.special.is_none() {
                    bag.special = Some(token.value.clone());
                }
            }
            _ => matched = false,
        }
        if matched {
            if let Some(slot) = consumed.get_mut(index) {
                *slot = true;
            }
        }
    }
    bag
}

pub fn canonical_service_text(value: &str) -> Option<String> {
    canonical_service(value).map(str::to_string)
}

pub fn canonical_lang_text(value: &str) -> Option<&'static str> {
    canonical_lang(value)
}
