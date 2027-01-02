use crate::text::js_trim;
use crate::title::{alias_search_title, assemble_title_words, has_cyrillic};
use crate::tokens::canonical_lang;
use crate::types::{
    ClassifiedToken, DirContext, MediaEpisode, MediaFileKind, MediaFileParse, MediaTokenKind,
};

pub(crate) fn round_confidence(value: f64) -> f64 {
    let rounded = ((value * 100.0) + 0.5).floor() / 100.0;
    rounded.max(0.0)
}

fn optional_string(value: Option<String>) -> Option<String> {
    value.filter(|item| !item.is_empty())
}

pub(crate) fn collect_audio_langs(tokens: &[ClassifiedToken]) -> Vec<String> {
    let mut langs: Vec<String> = Vec::new();
    let mut index = 0usize;
    while index < tokens.len() {
        let token = &tokens[index];
        if token.kind != MediaTokenKind::Audio || token.bracket_group.is_none() {
            index += 1;
            continue;
        }
        let group_id = token.bracket_group;
        let mut run = index;
        while run < tokens.len() && tokens[run].bracket_group == group_id {
            run += 1;
        }
        for candidate in &tokens[index..run] {
            if candidate.kind == MediaTokenKind::Lang {
                if let Some(lang) = canonical_lang(&candidate.value) {
                    if !langs.iter().any(|item| item == lang) {
                        langs.push(lang.to_string());
                    }
                }
            }
        }
        index = run;
    }
    langs
}

fn build_episode(
    number: Option<u32>,
    number_alt: Option<u32>,
    ep_title: Option<&str>,
    version: Option<u32>,
    of_total: Option<u32>,
) -> MediaEpisode {
    MediaEpisode {
        number,
        number_alt,
        title: ep_title
            .filter(|title| !title.is_empty())
            .map(str::to_string),
        of_total,
        version,
    }
}

pub(crate) struct LeadingHit {
    pub episode: Option<u32>,
    pub episode_alt: Option<u32>,
    pub ep_title: String,
    pub part: Option<u32>,
    pub year: Option<u32>,
    pub kind: MediaFileKind,
    pub type_: Option<String>,
    pub dub: bool,
    pub source: Option<String>,
    pub service: Option<String>,
    pub codec: Option<String>,
    pub resolution: Option<String>,
    pub depth: Option<String>,
    pub audio: Option<String>,
    pub audio_langs: Vec<String>,
    pub subs: Vec<String>,
    pub sub_variant: Option<String>,
    pub crc: Option<String>,
    pub tags: Vec<String>,
    pub groups: Vec<String>,
    pub langs: Vec<String>,
    pub confidence: f64,
}

pub(crate) fn finish_leading(ctx: &DirContext, hit: LeadingHit) -> MediaFileParse {
    let title = ctx.title_words.join(" ");
    let search_title = alias_search_title(&title)
        .map(str::to_string)
        .unwrap_or_else(|| title.clone());
    let mut lang = if hit.langs.is_empty() {
        ctx.langs.clone()
    } else {
        hit.langs
    };
    if lang.is_empty() && has_cyrillic(&format!("{} {}", title, hit.ep_title)) {
        lang.push("rus".to_string());
    }
    let audio_lang = if hit.audio_langs.is_empty() {
        None
    } else {
        Some(hit.audio_langs)
    };
    MediaFileParse {
        title,
        search_title,
        season: None,
        part: hit.part,
        episode: build_episode(
            hit.episode,
            hit.episode_alt,
            Some(&hit.ep_title),
            None,
            None,
        ),
        year: hit.year,
        kind: hit.kind,
        groups: hit.groups,
        lang,
        audio: optional_string(hit.audio),
        audio_lang,
        subs: if hit.subs.is_empty() {
            None
        } else {
            Some(hit.subs)
        },
        source: optional_string(hit.source.or_else(|| ctx.source.clone())),
        service: optional_string(hit.service.or_else(|| ctx.service.clone())),
        codec: optional_string(hit.codec.or_else(|| ctx.codec.clone())),
        resolution: optional_string(hit.resolution.or_else(|| ctx.resolution.clone())),
        depth: optional_string(hit.depth),
        crc: optional_string(hit.crc),
        sequel: None,
        arc: None,
        variant: None,
        special: None,
        sidecar: None,
        tags: hit.tags,
        confidence: round_confidence(hit.confidence),
        type_: optional_string(hit.type_),
        dub: hit.dub,
        sub_variant: optional_string(hit.sub_variant),
    }
}

pub(crate) struct SequelHit {
    pub sequel: u32,
    pub year: Option<u32>,
    pub kind: MediaFileKind,
    pub type_: Option<String>,
    pub dub: bool,
    pub source: Option<String>,
    pub service: Option<String>,
    pub codec: Option<String>,
    pub resolution: Option<String>,
    pub depth: Option<String>,
    pub audio: Option<String>,
    pub audio_langs: Vec<String>,
    pub subs: Vec<String>,
    pub sub_variant: Option<String>,
    pub crc: Option<String>,
    pub tags: Vec<String>,
    pub groups: Vec<String>,
    pub langs: Vec<String>,
    pub confidence: f64,
}

pub(crate) fn finish_sequel(
    ctx: &DirContext,
    tokens: &[ClassifiedToken],
    consumed: &[bool],
    title_extras: &[String],
    hit: SequelHit,
) -> MediaFileParse {
    let mut extra_tags: Vec<String> = Vec::new();
    let mut title = assemble_title_words(tokens, consumed, &mut extra_tags, title_extras).join(" ");
    if title.is_empty() {
        title = ctx.title_words.join(" ");
    }
    let search_title = alias_search_title(&title)
        .map(str::to_string)
        .unwrap_or_else(|| title.clone());
    let mut tags = hit.tags;
    tags.extend(extra_tags);
    MediaFileParse {
        title,
        search_title,
        season: None,
        part: None,
        episode: MediaEpisode::default(),
        year: hit.year,
        kind: hit.kind,
        groups: hit.groups,
        lang: hit.langs,
        audio: optional_string(hit.audio),
        audio_lang: if hit.audio_langs.is_empty() {
            None
        } else {
            Some(hit.audio_langs)
        },
        subs: if hit.subs.is_empty() {
            None
        } else {
            Some(hit.subs)
        },
        source: optional_string(hit.source),
        service: optional_string(hit.service),
        codec: optional_string(hit.codec),
        resolution: optional_string(hit.resolution),
        depth: optional_string(hit.depth),
        crc: optional_string(hit.crc),
        sequel: Some(hit.sequel),
        arc: None,
        variant: None,
        special: None,
        sidecar: None,
        tags,
        confidence: round_confidence(hit.confidence),
        type_: optional_string(hit.type_),
        dub: hit.dub,
        sub_variant: optional_string(hit.sub_variant),
    }
}

pub(crate) struct LeadingEpisodeResult {
    pub ep_title: String,
    pub part: Option<u32>,
}

pub(crate) fn leading_episode(rest: &str, part: Option<u32>) -> LeadingEpisodeResult {
    let bytes = rest.as_bytes();
    let mut matching_paren: Option<(usize, usize)> = None;
    for index in 0..bytes.len() {
        if bytes[index] != b'(' {
            continue;
        }
        let Some(close_rel) = bytes[index + 1..].iter().position(|byte| *byte == b')') else {
            continue;
        };
        let close = index + 1 + close_rel;
        let remainder = &rest[close + 1..];
        if remainder.chars().all(crate::text::is_js_space) {
            matching_paren = Some((index, close));
            break;
        }
    }
    let Some((open, close)) = matching_paren else {
        return LeadingEpisodeResult {
            ep_title: rest.to_string(),
            part,
        };
    };
    let inner = &rest[open + 1..close];
    if inner.is_empty() {
        return LeadingEpisodeResult {
            ep_title: rest.to_string(),
            part,
        };
    }
    let Some(new_part) = find_part_in_paren(inner) else {
        return LeadingEpisodeResult {
            ep_title: rest.to_string(),
            part,
        };
    };
    LeadingEpisodeResult {
        ep_title: js_trim(&rest[..open]).to_string(),
        part: Some(new_part),
    }
}

fn find_part_in_paren(inner: &str) -> Option<u32> {
    let bytes = inner.as_bytes();
    for index in 0..bytes.len() {
        if index + 4 > bytes.len() {
            break;
        }
        if !bytes[index..index + 4].eq_ignore_ascii_case(b"part") {
            continue;
        }
        let mut cursor = index + 4;
        let space_start = cursor;
        while cursor < bytes.len() {
            let ch = inner[cursor..].chars().next().unwrap();
            if crate::text::is_js_space(ch) {
                cursor += ch.len_utf8();
            } else {
                break;
            }
        }
        if cursor == space_start || cursor >= bytes.len() {
            continue;
        }
        if !bytes[cursor].is_ascii_digit() {
            continue;
        }
        let digit_start = cursor;
        while cursor < bytes.len() && bytes[cursor].is_ascii_digit() {
            cursor += 1;
        }
        return Some(crate::text::parse_digits(&inner[digit_start..cursor]));
    }
    None
}
