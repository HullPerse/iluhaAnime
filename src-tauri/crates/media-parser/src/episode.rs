use crate::classify::find_of_total;
use crate::text::{digits_in_range, is_js_space, parse_digits};
use crate::types::{ClassifiedToken, MediaTokenEnclosed, MediaTokenKind};

#[derive(Debug, Clone)]
pub(crate) struct SeasonHit {
    pub season: u32,
    pub variant: Option<String>,
    pub consumed: Vec<bool>,
}

#[derive(Debug, Clone)]
pub(crate) struct PartHit {
    pub part: Option<u32>,
    pub consumed: Vec<bool>,
}

#[derive(Debug, Clone)]
pub(crate) struct EpisodeHit {
    pub number: Option<u32>,
    pub number_alt: Option<u32>,
    pub version: Option<u32>,
    pub of_total: Option<u32>,
    pub atom_index: i32,
    pub fallback_index: i32,
    pub consumed: Vec<bool>,
}

pub(crate) fn extract_season(tokens: &[ClassifiedToken]) -> SeasonHit {
    let mut consumed = vec![false; tokens.len()];
    for (index, token) in tokens.iter().enumerate() {
        if let Some(season) = atom_season(token, index, &mut consumed) {
            return SeasonHit {
                season,
                variant: None,
                consumed,
            };
        }
    }
    SeasonHit {
        season: 0,
        variant: None,
        consumed,
    }
}

fn atom_season(token: &ClassifiedToken, index: usize, consumed: &mut [bool]) -> Option<u32> {
    let short = parse_short_season(&token.value);
    if token.kind == MediaTokenKind::SeasonEpisode {
        let (season, _) = parse_season_episode_anchored(&token.value)?;
        consumed[index] = true;
        return Some(season);
    }
    if token.kind == MediaTokenKind::Season {
        if let Some(season) = short {
            consumed[index] = true;
            return Some(season);
        }
        if let Some(season) = parse_ordinal_season(&token.value) {
            consumed[index] = true;
            return Some(season);
        }
    }
    None
}

fn parse_short_season(value: &str) -> Option<u32> {
    let bytes = value.as_bytes();
    if bytes
        .first()
        .is_some_and(|byte| *byte == b's' || *byte == b'S')
        && bytes.len() > 1
        && bytes[1..].iter().all(|byte| byte.is_ascii_digit())
    {
        return Some(parse_digits(&value[1..]));
    }
    None
}

fn parse_ordinal_season(value: &str) -> Option<u32> {
    let bytes = value.as_bytes();
    if bytes.len() < 3 {
        return None;
    }
    let suffix = &bytes[bytes.len() - 2..];
    let is_suffix = suffix.eq_ignore_ascii_case(b"st")
        || suffix.eq_ignore_ascii_case(b"nd")
        || suffix.eq_ignore_ascii_case(b"rd")
        || suffix.eq_ignore_ascii_case(b"th");
    if !is_suffix {
        return None;
    }
    let digits = &bytes[..bytes.len() - 2];
    if digits.is_empty() || !digits.iter().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    Some(parse_digits(&value[..value.len() - 2]))
}

fn parse_season_episode_anchored(value: &str) -> Option<(u32, u32)> {
    let bytes = value.as_bytes();
    if bytes
        .first()
        .is_none_or(|byte| *byte != b's' && *byte != b'S')
    {
        return None;
    }
    for season_digits in 1..=2usize {
        let e_index = 1 + season_digits;
        if e_index >= bytes.len() {
            break;
        }
        if !bytes[1..e_index].iter().all(|byte| byte.is_ascii_digit()) {
            break;
        }
        if bytes[e_index] == b'e' || bytes[e_index] == b'E' {
            let ep = &bytes[e_index + 1..];
            if (1..=4).contains(&ep.len()) && ep.iter().all(|byte| byte.is_ascii_digit()) {
                return Some((
                    parse_digits(&value[1..e_index]),
                    parse_digits(&value[e_index + 1..]),
                ));
            }
            return None;
        }
    }
    None
}

fn is_tv_word(value: &str) -> bool {
    value.eq_ignore_ascii_case("tv") || value.to_lowercase() == "тв"
}

fn is_count_word(value: &str) -> bool {
    value.eq_ignore_ascii_case("of") || value.to_lowercase() == "из"
}

pub(crate) fn is_count_pair(tokens: &[ClassifiedToken], digit_index: usize) -> bool {
    let Some(joiner) = tokens.get(digit_index + 1) else {
        return false;
    };
    let Some(total) = tokens.get(digit_index + 2) else {
        return false;
    };
    is_count_word(&joiner.value)
        && total.kind == MediaTokenKind::Episode
        && digits_in_range(&total.value, 1, 4)
}

pub(crate) fn extract_tv_season(
    tokens: &[ClassifiedToken],
    consumed: &mut [bool],
) -> Option<(u32, Option<String>)> {
    for (index, token) in tokens.iter().enumerate() {
        let Some(next) = tokens.get(index + 1) else {
            continue;
        };
        let non_digit = token
            .value
            .bytes()
            .next()
            .is_none_or(|byte| !byte.is_ascii_digit());
        let condition =
            token.kind == MediaTokenKind::Season && non_digit && !is_s_pattern(&token.value);
        if condition && next.kind == MediaTokenKind::Episode && digits_in_range(&next.value, 1, 2) {
            consumed[index] = true;
            consumed[index + 1] = true;
            return Some((parse_digits(&next.value), None));
        }
        let condition2 = is_tv_word(&token.value)
            && digits_in_range(&next.value, 1, 2)
            && (token.kind == MediaTokenKind::Type || next.kind == MediaTokenKind::Episode)
            && !is_count_pair(tokens, index + 1);
        if condition2 {
            let season = parse_digits(&next.value);
            consumed[index] = true;
            consumed[index + 1] = true;
            return Some((season, Some(format!("TV-{season}"))));
        }
    }
    None
}

fn is_s_pattern(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes
        .first()
        .is_some_and(|byte| *byte == b's' || *byte == b'S')
        && bytes.len() > 1
        && bytes[1..].iter().all(|byte| byte.is_ascii_digit())
}

pub(crate) fn extract_part(tokens: &[ClassifiedToken]) -> PartHit {
    let mut consumed = vec![false; tokens.len()];
    for (index, token) in tokens.iter().enumerate() {
        if token.kind != MediaTokenKind::Part {
            continue;
        }
        let bytes = token.value.as_bytes();
        let mut digit_start = None;
        for (position, byte) in bytes.iter().enumerate() {
            if byte.is_ascii_digit() {
                digit_start = Some(position);
                break;
            }
        }
        if let Some(start) = digit_start {
            let mut end = start;
            while end < bytes.len() && bytes[end].is_ascii_digit() {
                end += 1;
            }
            consumed[index] = true;
            return PartHit {
                part: Some(parse_digits(&token.value[start..end])),
                consumed,
            };
        }
        if let Some(next) = tokens.get(index + 1) {
            if next.kind == MediaTokenKind::Episode && digits_in_range(&next.value, 1, 2) {
                consumed[index] = true;
                consumed[index + 1] = true;
                return PartHit {
                    part: Some(parse_digits(&next.value)),
                    consumed,
                };
            }
        }
    }
    PartHit {
        part: None,
        consumed,
    }
}

struct EpisodeCandidate {
    number: Option<u32>,
    number_alt: Option<u32>,
    version: Option<u32>,
    of_total: Option<u32>,
    atom_index: i32,
    fallback_index: i32,
}

fn find_atom_episode(
    tokens: &[ClassifiedToken],
    consumed: &mut [bool],
) -> Option<EpisodeCandidate> {
    for (index, token) in tokens.iter().enumerate() {
        if token.kind != MediaTokenKind::SeasonEpisode {
            continue;
        }
        if let Some((_, episode)) = parse_season_episode_anchored(&token.value) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(episode),
                number_alt: None,
                version: None,
                of_total: None,
                atom_index: index as i32,
                fallback_index: -1,
            });
        }
    }
    None
}

fn parse_short_episode(value: &str) -> Option<u32> {
    let bytes = value.as_bytes();
    if bytes
        .first()
        .is_some_and(|byte| *byte == b'e' || *byte == b'E')
        && bytes.len() > 1
        && bytes[1..].iter().all(|byte| byte.is_ascii_digit())
    {
        return Some(parse_digits(&value[1..]));
    }
    None
}

fn find_short_episode(
    tokens: &[ClassifiedToken],
    consumed: &mut [bool],
) -> Option<EpisodeCandidate> {
    for (index, token) in tokens.iter().enumerate() {
        if token.kind != MediaTokenKind::Episode {
            continue;
        }
        if let Some(number) = parse_short_episode(&token.value) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(number),
                number_alt: None,
                version: None,
                of_total: None,
                atom_index: -1,
                fallback_index: -1,
            });
        }
    }
    None
}

fn parse_version_glued(value: &str) -> Option<(u32, u32)> {
    let bytes = value.as_bytes();
    for split in 1..=4usize {
        if split + 1 >= bytes.len() {
            break;
        }
        if !bytes[..split].iter().all(|byte| byte.is_ascii_digit()) {
            break;
        }
        if bytes[split] == b'v' || bytes[split] == b'V' {
            let rest = &bytes[split + 1..];
            if !rest.is_empty() && rest.iter().all(|byte| byte.is_ascii_digit()) {
                return Some((
                    parse_digits(&value[..split]),
                    parse_digits(&value[split + 1..]),
                ));
            }
            return None;
        }
    }
    None
}

fn parse_version_spaced_paren(value: &str) -> Option<(u32, u32)> {
    let chars: Vec<char> = value.chars().collect();
    let mut index = 0usize;
    while index < chars.len() && index < 4 && chars[index].is_ascii_digit() {
        index += 1;
    }
    if index == 0 || index > 4 {
        return None;
    }
    if index < chars.len() && chars[index].is_ascii_digit() {
        return None;
    }
    let digits1: String = chars[..index].iter().collect();
    while index < chars.len() && is_js_space(chars[index]) {
        index += 1;
    }
    if index >= chars.len() || chars[index] != '(' {
        return None;
    }
    index += 1;
    if index >= chars.len() || (chars[index] != 'v' && chars[index] != 'V') {
        return None;
    }
    index += 1;
    let digits_start = index;
    while index < chars.len() && chars[index].is_ascii_digit() {
        index += 1;
    }
    if index == digits_start || index >= chars.len() || chars[index] != ')' {
        return None;
    }
    if index + 1 != chars.len() {
        return None;
    }
    let digits2: String = chars[digits_start..index].iter().collect();
    Some((parse_digits(&digits1), parse_digits(&digits2)))
}

fn parse_v_marker(value: &str) -> Option<u32> {
    let bytes = value.as_bytes();
    if bytes.first() == Some(&b'(') && bytes.last() == Some(&b')') {
        if bytes.len() < 4 {
            return None;
        }
        let inner = &value[1..value.len() - 1];
        return parse_short_v(inner);
    }
    parse_short_v(value)
}

fn parse_short_v(value: &str) -> Option<u32> {
    let bytes = value.as_bytes();
    if bytes
        .first()
        .is_some_and(|byte| *byte == b'v' || *byte == b'V')
        && bytes.len() > 1
        && bytes[1..].iter().all(|byte| byte.is_ascii_digit())
    {
        return Some(parse_digits(&value[1..]));
    }
    None
}

fn find_version_episode(
    tokens: &[ClassifiedToken],
    consumed: &mut [bool],
) -> Option<EpisodeCandidate> {
    for index in (0..tokens.len()).rev() {
        if consumed[index] {
            continue;
        }
        let token = &tokens[index];
        if !matches!(
            token.kind,
            MediaTokenKind::Episode | MediaTokenKind::Unknown | MediaTokenKind::Title
        ) || token.enclosed != MediaTokenEnclosed::Plain
        {
            continue;
        }
        if let Some((number, version)) = parse_version_glued(&token.value) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(number),
                number_alt: None,
                version: Some(version),
                of_total: None,
                atom_index: -1,
                fallback_index: index as i32,
            });
        }
        if let Some((number, version)) = parse_version_spaced_paren(&token.value) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(number),
                number_alt: None,
                version: Some(version),
                of_total: None,
                atom_index: -1,
                fallback_index: index as i32,
            });
        }
        if digits_in_range(&token.value, 1, 4) {
            if let Some(next) = tokens.get(index + 1) {
                let condition =
                    matches!(next.kind, MediaTokenKind::Unknown | MediaTokenKind::Title)
                        && matches!(
                            next.enclosed,
                            MediaTokenEnclosed::Plain | MediaTokenEnclosed::Paren
                        );
                if condition {
                    if let Some(version) = parse_v_marker(&next.value) {
                        consumed[index] = true;
                        consumed[index + 1] = true;
                        return Some(EpisodeCandidate {
                            number: Some(parse_digits(&token.value)),
                            number_alt: None,
                            version: Some(version),
                            of_total: None,
                            atom_index: -1,
                            fallback_index: index as i32,
                        });
                    }
                }
            }
        }
    }
    None
}

fn parse_range_value(value: &str) -> Option<(u32, u32)> {
    let mut split: Option<(usize, usize)> = None;
    for (index, ch) in value.char_indices() {
        if matches!(ch, '-' | '~' | '～' | '〜') {
            if split.is_some() {
                return None;
            }
            split = Some((index, ch.len_utf8()));
        }
    }
    let (index, width) = split?;
    let first = &value[..index];
    let second = &value[index + width..];
    if digits_in_range(first, 1, 4) && digits_in_range(second, 1, 4) {
        Some((parse_digits(first), parse_digits(second)))
    } else {
        None
    }
}

fn find_bracket_episode(
    tokens: &[ClassifiedToken],
    consumed: &mut [bool],
) -> Option<EpisodeCandidate> {
    for (index, token) in tokens.iter().enumerate() {
        if token.kind != MediaTokenKind::Episode {
            continue;
        }
        if let Some((number, number_alt)) = parse_range_value(&token.value) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(number),
                number_alt: Some(number_alt),
                version: None,
                of_total: None,
                atom_index: -1,
                fallback_index: -1,
            });
        }
        if token.enclosed == MediaTokenEnclosed::Plain {
            continue;
        }
        if digits_in_range(&token.value, 1, 4) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(parse_digits(&token.value)),
                number_alt: None,
                version: None,
                of_total: None,
                atom_index: -1,
                fallback_index: -1,
            });
        }
        if let Some((number, total)) = find_of_total(&token.value) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(number),
                number_alt: None,
                version: None,
                of_total: Some(total),
                atom_index: -1,
                fallback_index: -1,
            });
        }
        if let Some((number, number_alt)) = parse_range_value(&token.value) {
            consumed[index] = true;
            return Some(EpisodeCandidate {
                number: Some(number),
                number_alt: Some(number_alt),
                version: None,
                of_total: None,
                atom_index: -1,
                fallback_index: -1,
            });
        }
    }
    None
}

fn range_joiner(value: &str) -> bool {
    matches!(value, "~" | "～" | "〜")
}

fn find_tilde_range(tokens: &[ClassifiedToken], consumed: &mut [bool]) -> Option<EpisodeCandidate> {
    if tokens.len() < 3 {
        return None;
    }
    for index in 0..tokens.len() - 2 {
        if consumed[index] || consumed[index + 1] || consumed[index + 2] {
            continue;
        }
        let first = &tokens[index];
        let joiner = &tokens[index + 1];
        let last = &tokens[index + 2];
        if first.kind != MediaTokenKind::Episode || !digits_in_range(&first.value, 1, 4) {
            continue;
        }
        if !range_joiner(&joiner.value) {
            continue;
        }
        if last.kind != MediaTokenKind::Episode || !digits_in_range(&last.value, 1, 4) {
            continue;
        }
        consumed[index] = true;
        consumed[index + 1] = true;
        consumed[index + 2] = true;
        return Some(EpisodeCandidate {
            number: Some(parse_digits(&first.value)),
            number_alt: Some(parse_digits(&last.value)),
            version: None,
            of_total: None,
            atom_index: -1,
            fallback_index: -1,
        });
    }
    None
}

fn find_count_pair(tokens: &[ClassifiedToken], consumed: &mut [bool]) -> Option<EpisodeCandidate> {
    for (index, token) in tokens.iter().enumerate() {
        if token.kind != MediaTokenKind::Episode
            || !digits_in_range(&token.value, 1, 4)
            || consumed[index]
            || !is_count_pair(tokens, index)
        {
            continue;
        }
        let Some(total) = tokens.get(index + 2) else {
            continue;
        };
        consumed[index] = true;
        consumed[index + 1] = true;
        consumed[index + 2] = true;
        return Some(EpisodeCandidate {
            number: Some(parse_digits(&token.value)),
            number_alt: None,
            version: None,
            of_total: Some(parse_digits(&total.value)),
            atom_index: -1,
            fallback_index: -1,
        });
    }
    None
}

fn find_fallback_episode(
    tokens: &[ClassifiedToken],
    _consumed: &mut [bool],
) -> Option<EpisodeCandidate> {
    let mut last: Option<usize> = None;
    for (index, token) in tokens.iter().enumerate() {
        if token.kind == MediaTokenKind::Episode && digits_in_range(&token.value, 1, 4) {
            last = Some(index);
        }
    }
    last.map(|index| EpisodeCandidate {
        number: None,
        number_alt: None,
        version: None,
        of_total: None,
        atom_index: -1,
        fallback_index: index as i32,
    })
}

pub(crate) fn extract_episode(tokens: &[ClassifiedToken]) -> EpisodeHit {
    let mut consumed = vec![false; tokens.len()];
    let candidate = find_atom_episode(tokens, &mut consumed)
        .or_else(|| find_short_episode(tokens, &mut consumed))
        .or_else(|| find_version_episode(tokens, &mut consumed))
        .or_else(|| find_bracket_episode(tokens, &mut consumed))
        .or_else(|| find_count_pair(tokens, &mut consumed))
        .or_else(|| find_tilde_range(tokens, &mut consumed))
        .or_else(|| find_fallback_episode(tokens, &mut consumed))
        .unwrap_or(EpisodeCandidate {
            number: None,
            number_alt: None,
            version: None,
            of_total: None,
            atom_index: -1,
            fallback_index: -1,
        });
    EpisodeHit {
        number: candidate.number,
        number_alt: candidate.number_alt,
        version: candidate.version,
        of_total: candidate.of_total,
        atom_index: candidate.atom_index,
        fallback_index: candidate.fallback_index,
        consumed,
    }
}
