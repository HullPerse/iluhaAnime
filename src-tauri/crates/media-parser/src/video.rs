use std::sync::Arc;

use crate::classify::{classify_media_tokens, collect_fields};
use crate::episode::{
    extract_episode, extract_part, extract_season, extract_tv_season, PartHit, SeasonHit,
};
use crate::lru::PairLru;
use crate::parts::{
    collect_audio_langs, finish_leading, finish_sequel, leading_episode, round_confidence,
    LeadingHit, SequelHit,
};
use crate::segments::resolve_segments;
use crate::text::{contains_ignore_ascii_case, is_js_space, js_trim, parse_digits};
use crate::title::{
    absorb_consumed, absorb_strings, assemble_title_words, decide_fallback_episode,
    drop_season_descriptors, drop_trailing_single, extract_ep_title, finalize_search_title,
    has_cyrillic, match_known_arc, FallbackDecision, FallbackOptions,
};
use crate::tokenize::tokenize_media_name;
use crate::tokens::roman_season;
use crate::types::{
    ClassifiedToken, DirContext, FieldBag, MediaEpisode, MediaFileKind, MediaFileParse,
    MediaTokenKind,
};

pub(crate) struct LeadingMatch {
    pub number: u32,
    pub rest: String,
}

pub(crate) struct RangeMatch {
    pub start: u32,
    pub end: u32,
    pub rest: String,
}

struct VideoHead {
    tokens: Arc<Vec<ClassifiedToken>>,
    consumed: Vec<bool>,
    season: Option<u32>,
    variant: Option<String>,
    part: Option<u32>,
    episode: Option<u32>,
    episode_alt: Option<u32>,
    episode_version: Option<u32>,
    of_total: Option<u32>,
    atom_index: i32,
    fallback_index: i32,
    bag: FieldBag,
    year: Option<u32>,
    kind: MediaFileKind,
    confidence: f64,
    leading: Option<LeadingMatch>,
    range_match: Option<RangeMatch>,
    title_extras: Vec<String>,
    tags: Vec<String>,
}

fn classify_cached(
    cache: &mut PairLru<Arc<Vec<ClassifiedToken>>>,
    stem: &str,
) -> Arc<Vec<ClassifiedToken>> {
    if let Some(cached) = cache.get_key_cloned(stem) {
        return cached;
    }
    let result = Arc::new(classify_media_tokens(tokenize_media_name(stem)));
    cache.set_key(stem, Arc::clone(&result));
    result
}

fn match_leading_number(stem: &str) -> Option<LeadingMatch> {
    let bytes = stem.as_bytes();
    let mut digits = 0usize;
    while digits < 4 && digits < bytes.len() && bytes[digits].is_ascii_digit() {
        digits += 1;
    }
    if digits == 0 || digits >= bytes.len() || bytes[digits] != b'.' {
        return None;
    }
    if digits < bytes.len() && bytes.get(digits).is_some_and(|b| *b == b'.') {
        let after_dot = digits + 1;
        let rest = match_rest_after_dot(stem, after_dot)?;
        if rest.contains(' ') {
            return Some(LeadingMatch {
                number: parse_digits(&stem[..digits]),
                rest: rest.to_string(),
            });
        }
    }
    None
}

fn has_js_line_terminator(value: &str) -> bool {
    value
        .chars()
        .any(|ch| matches!(ch, '\n' | '\r' | '\u{2028}' | '\u{2029}'))
}

fn match_rest_after_dot(stem: &str, after_dot: usize) -> Option<&str> {
    if after_dot >= stem.len() {
        return None;
    }
    let mut cursor = after_dot;
    let mut last_space_start = after_dot;
    while cursor < stem.len() {
        let ch = stem[cursor..].chars().next()?;
        if is_js_space(ch) {
            last_space_start = cursor;
            cursor += ch.len_utf8();
        } else {
            break;
        }
    }
    let rest = if cursor == stem.len() {
        &stem[last_space_start..]
    } else {
        &stem[cursor..]
    };
    if rest.is_empty() || has_js_line_terminator(rest) {
        return None;
    }
    Some(rest)
}

fn match_range_leading(stem: &str) -> Option<RangeMatch> {
    let bytes = stem.as_bytes();
    let mut first_digits = 0usize;
    while first_digits < 4 && first_digits < bytes.len() && bytes[first_digits].is_ascii_digit() {
        first_digits += 1;
    }
    if first_digits == 0 || bytes.get(first_digits) != Some(&b'-') {
        return None;
    }
    let second_start = first_digits + 1;
    let mut second_digits = 0usize;
    while second_digits < 4
        && second_start + second_digits < bytes.len()
        && bytes[second_start + second_digits].is_ascii_digit()
    {
        second_digits += 1;
    }
    if second_digits == 0 {
        return None;
    }
    let dot_index = second_start + second_digits;
    if bytes.get(dot_index) != Some(&b'.') {
        return None;
    }
    let rest = match_rest_after_dot(stem, dot_index + 1)?;
    Some(RangeMatch {
        start: parse_digits(&stem[..first_digits]),
        end: parse_digits(&stem[second_start..dot_index]),
        rest: rest.to_string(),
    })
}

fn init_video_kind(tokens: &[ClassifiedToken], bag: &FieldBag) -> MediaFileKind {
    if bag.special.is_some() {
        return MediaFileKind::Special;
    }
    let theatrical = tokens.iter().any(|token| {
        token.kind == MediaTokenKind::Type && contains_ignore_ascii_case(&token.value, "gekijouban")
    });
    if theatrical {
        return MediaFileKind::Movie;
    }
    if let Some(type_) = &bag.type_ {
        let lower = type_.to_lowercase();
        if lower != "tv" && lower != "gekijouban" {
            return MediaFileKind::Movie;
        }
    }
    MediaFileKind::Tv
}

fn start_video_head(
    ctx: &DirContext,
    stem: &str,
    classify_cache: &mut PairLru<Arc<Vec<ClassifiedToken>>>,
) -> VideoHead {
    let leading = match_leading_number(stem);
    let range_match = match_range_leading(stem);
    let tokens = classify_cached(classify_cache, stem);
    let mut consumed = vec![false; tokens.len()];

    let season_hit: SeasonHit = extract_season(&tokens);
    absorb_consumed(&mut consumed, &season_hit.consumed);
    let mut season = if season_hit.season > 0 {
        Some(season_hit.season)
    } else {
        None
    };
    let mut variant = season_hit.variant;
    if season.is_none() {
        if let Some((tv_season, tv_variant)) = extract_tv_season(&tokens, &mut consumed) {
            season = Some(tv_season);
            variant = tv_variant;
        }
    }

    let part_hit: PartHit = extract_part(&tokens);
    absorb_consumed(&mut consumed, &part_hit.consumed);
    let episode_hit = extract_episode(&tokens);
    absorb_consumed(&mut consumed, &episode_hit.consumed);
    let mut bag = collect_fields(&tokens, &mut consumed);
    absorb_strings(&mut bag.subs, &ctx.subs);
    if bag.sub_variant.is_none() {
        bag.sub_variant = ctx.sub_variant.clone();
    }

    let mut confidence = 1.0f64;
    if season.is_none() && ctx.season.is_some() {
        season = ctx.season;
        confidence -= 0.1;
    } else if season.is_some() && ctx.season.is_some() && ctx.season != season {
        confidence -= 0.15;
    }
    if bag.year.is_some() && ctx.year.is_some() && bag.year != ctx.year {
        confidence -= 0.1;
    }

    let mut episode = episode_hit.number;
    if let Some(special) = &bag.special {
        if episode.is_none() {
            let bytes = special.as_bytes();
            let mut end = bytes.len();
            while end > 0 && bytes[end - 1].is_ascii_digit() {
                end -= 1;
            }
            if end < bytes.len() {
                episode = Some(parse_digits(&special[end..]));
            }
        }
    }
    let year = bag.year.or(ctx.year);
    let kind = init_video_kind(&tokens, &bag);
    let tags = bag.tags.clone();
    let part = part_hit.part;
    let of_total = episode_hit.of_total.or(ctx.of_total);
    let episode_alt = episode_hit.number_alt;
    let episode_version = episode_hit.version;
    let atom_index = episode_hit.atom_index;
    let fallback_index = episode_hit.fallback_index;
    VideoHead {
        tokens,
        consumed,
        season,
        variant,
        part,
        episode,
        episode_alt,
        episode_version,
        of_total,
        atom_index,
        fallback_index,
        bag,
        year,
        kind,
        confidence,
        leading,
        range_match,
        title_extras: Vec::new(),
        tags,
    }
}

fn apply_leading_return(ctx: &DirContext, head: &VideoHead) -> Option<MediaFileParse> {
    let base = || LeadingHit {
        episode: None,
        episode_alt: None,
        ep_title: String::new(),
        part: head.part,
        year: head.year,
        kind: head.kind,
        type_: head.bag.type_.clone(),
        dub: head.bag.dub,
        source: head.bag.source.clone(),
        service: head.bag.service.clone(),
        codec: head.bag.codec.clone(),
        resolution: head.bag.resolution.clone(),
        depth: head.bag.depth.clone(),
        audio: head.bag.audio.clone(),
        audio_langs: collect_audio_langs(&head.tokens),
        subs: head.bag.subs.clone(),
        sub_variant: head.bag.sub_variant.clone(),
        crc: head.bag.crc.clone(),
        tags: head.bag.tags.clone(),
        groups: head.bag.groups.clone(),
        langs: head.bag.langs.clone(),
        confidence: head.confidence - 0.2,
    };
    if let Some(range) = &head.range_match {
        let mut hit = base();
        hit.episode = Some(range.start);
        hit.episode_alt = Some(range.end);
        hit.ep_title = js_trim(&range.rest).to_string();
        return Some(finish_leading(ctx, hit));
    }
    if let Some(leading) = &head.leading {
        let parsed = leading_episode(js_trim(&leading.rest), head.part);
        let mut hit = base();
        hit.episode = Some(leading.number);
        hit.ep_title = parsed.ep_title;
        hit.part = parsed.part;
        return Some(finish_leading(ctx, hit));
    }
    None
}

fn apply_fallback_return(
    ctx: &DirContext,
    stem: &str,
    head: &mut VideoHead,
) -> Option<MediaFileParse> {
    if head.episode.is_some() || head.fallback_index < 0 {
        return None;
    }
    let fallback_token = head.tokens.get(head.fallback_index as usize)?;
    let token_value = fallback_token.value.clone();
    let decision = decide_fallback_episode(
        &token_value,
        stem,
        &FallbackOptions {
            season: head.season,
            year: head.year,
            has_tech: head.bag.source.is_some()
                || head.bag.service.is_some()
                || head.bag.codec.is_some(),
            has_movie_root: ctx.has_movie_root,
            dir_has_title: !ctx.title_words.is_empty(),
        },
    );
    match decision {
        FallbackDecision::Sequel(value) => {
            head.consumed[head.fallback_index as usize] = true;
            let hit = SequelHit {
                sequel: value,
                year: head.year,
                kind: MediaFileKind::Movie,
                type_: head.bag.type_.clone(),
                dub: head.bag.dub,
                source: head.bag.source.clone(),
                service: head.bag.service.clone(),
                codec: head.bag.codec.clone(),
                resolution: head.bag.resolution.clone(),
                depth: head.bag.depth.clone(),
                audio: head.bag.audio.clone(),
                audio_langs: collect_audio_langs(&head.tokens),
                subs: head.bag.subs.clone(),
                sub_variant: head.bag.sub_variant.clone(),
                crc: head.bag.crc.clone(),
                tags: head.bag.tags.clone(),
                groups: head.bag.groups.clone(),
                langs: head.bag.langs.clone(),
                confidence: head.confidence - 0.2,
            };
            Some(finish_sequel(ctx, &head.tokens, &head.consumed, &[], hit))
        }
        FallbackDecision::Title(_) => {
            head.title_extras.push(token_value);
            head.consumed[head.fallback_index as usize] = true;
            head.kind = MediaFileKind::Movie;
            None
        }
        FallbackDecision::Episode(value) => {
            head.episode = Some(value);
            head.consumed[head.fallback_index as usize] = true;
            None
        }
    }
}

fn decide_video_kind(head: &VideoHead, ctx: &DirContext) -> MediaFileKind {
    if head.episode.is_none() && head.year.is_some() && head.kind == MediaFileKind::Tv {
        return MediaFileKind::Movie;
    }
    if head.episode.is_none()
        && ctx.has_movie_root
        && head.kind == MediaFileKind::Tv
        && head.year.is_none()
    {
        return MediaFileKind::Movie;
    }
    if ctx.has_special && head.kind == MediaFileKind::Tv {
        return MediaFileKind::Special;
    }
    head.kind
}

struct BuiltTitle {
    title: String,
    arc: Option<String>,
    prefix: Option<String>,
    ep_title: Option<String>,
    movie_hint: bool,
}

fn build_video_title(
    head: &mut VideoHead,
    ctx: &DirContext,
    dir_raw: &str,
    stem: &str,
) -> BuiltTitle {
    let ep_title_hit = extract_ep_title(
        &head.tokens,
        head.atom_index,
        &mut head.consumed,
        head.fallback_index,
    );
    for ignored in &ep_title_hit.ignored {
        head.tags.push(ignored.clone());
    }
    let mut title_words = assemble_title_words(
        &head.tokens,
        &head.consumed,
        &mut head.tags,
        &head.title_extras,
    );
    if let Some(tail) = title_words.last() {
        let lower = tail.to_lowercase();
        if let Some(season) = roman_season(&lower) {
            if head.kind == MediaFileKind::Tv && head.episode.is_some() && head.season.is_none() {
                head.season = Some(season);
            }
        }
    }
    drop_trailing_single(&mut title_words);
    let cleaned = drop_season_descriptors(&title_words);
    let arc_match = match_known_arc(&cleaned);
    let mut arc = None;
    let base_words = if let Some((base, matched_arc)) = arc_match {
        arc = Some(matched_arc);
        base
    } else {
        cleaned
    };
    let mut fallback_title = base_words.join(" ");
    let dir_title = ctx.title_words.join(" ");
    if fallback_title.is_empty() && !dir_title.is_empty() {
        fallback_title = dir_title;
        head.confidence -= 0.2;
    }
    let seg = resolve_segments(stem, dir_raw, &fallback_title);
    let mut title = seg.title;
    if let Some(seg_arc) = seg.arc {
        arc = Some(seg_arc);
    }
    if title.is_empty() {
        title = fallback_title;
    }
    BuiltTitle {
        title,
        arc,
        prefix: seg.prefix,
        ep_title: ep_title_hit.title,
        movie_hint: seg.movie_hint,
    }
}

fn merge_video_context(head: &VideoHead, ctx: &DirContext) -> (Vec<String>, Vec<String>) {
    let mut groups = head.bag.groups.clone();
    for group in &ctx.groups {
        if !groups.iter().any(|item| item == group) {
            groups.push(group.clone());
        }
    }
    let mut langs = head.bag.langs.clone();
    for lang in &ctx.langs {
        if !langs.iter().any(|item| item == lang) {
            langs.push(lang.clone());
        }
    }
    for token in head.tokens.iter() {
        if token.kind == MediaTokenKind::Lang {
            if let Some(lang) = crate::classify::canonical_lang_text(&token.value) {
                if !langs.iter().any(|item| item == lang) {
                    langs.push(lang.to_string());
                }
            }
        }
    }
    (groups, langs)
}

fn build_video_result(
    head: VideoHead,
    title: BuiltTitle,
    search_title: String,
    groups: Vec<String>,
    langs: Vec<String>,
) -> MediaFileParse {
    let audio_langs = collect_audio_langs(&head.tokens);
    let ep_title = title.ep_title.filter(|value| !value.is_empty());
    let episode = MediaEpisode {
        number: head.episode,
        number_alt: head.episode_alt,
        title: ep_title,
        of_total: head.of_total,
        version: head.episode_version,
    };
    MediaFileParse {
        title: title.title,
        search_title,
        season: head.season,
        part: head.part,
        episode,
        year: head.year,
        kind: head.kind,
        groups,
        lang: langs,
        audio: head.bag.audio.filter(|value| !value.is_empty()),
        audio_lang: if audio_langs.is_empty() {
            None
        } else {
            Some(audio_langs)
        },
        subs: if head.bag.subs.is_empty() {
            None
        } else {
            Some(head.bag.subs)
        },
        source: head.bag.source.filter(|value| !value.is_empty()),
        service: head.bag.service.filter(|value| !value.is_empty()),
        codec: head.bag.codec.filter(|value| !value.is_empty()),
        resolution: head.bag.resolution.filter(|value| !value.is_empty()),
        depth: head.bag.depth.filter(|value| !value.is_empty()),
        crc: head.bag.crc.filter(|value| !value.is_empty()),
        sequel: None,
        arc: title.arc.filter(|value| !value.is_empty()),
        variant: head.variant.filter(|value| !value.is_empty()),
        special: head.bag.special.filter(|value| !value.is_empty()),
        sidecar: None,
        tags: head.tags,
        confidence: round_confidence(head.confidence),
        type_: head.bag.type_.filter(|value| !value.is_empty()),
        dub: head.bag.dub,
        sub_variant: head.bag.sub_variant.filter(|value| !value.is_empty()),
    }
}

pub(crate) fn resolve_video(
    ctx: &DirContext,
    dir_raw: &str,
    stem: &str,
    classify_cache: &mut PairLru<Arc<Vec<ClassifiedToken>>>,
) -> MediaFileParse {
    let mut head = start_video_head(ctx, stem, classify_cache);
    if let Some(early) = apply_leading_return(ctx, &head) {
        return early;
    }
    if let Some(sequel) = apply_fallback_return(ctx, stem, &mut head) {
        return sequel;
    }
    head.kind = decide_video_kind(&head, ctx);
    let built = build_video_title(&mut head, ctx, dir_raw, stem);
    if built.movie_hint && head.episode.is_none() {
        head.kind = MediaFileKind::Movie;
    }
    let (groups, langs) = merge_video_context(&head, ctx);
    let mut langs = langs;
    if head
        .tokens
        .iter()
        .any(|token| token.kind == MediaTokenKind::Unknown)
    {
        head.confidence -= 0.1;
    }
    if langs.is_empty()
        && has_cyrillic(&format!(
            "{} {}",
            built.title,
            built.ep_title.as_deref().unwrap_or("")
        ))
    {
        langs.push("rus".to_string());
    }
    let search_title = finalize_search_title(
        &built.title,
        built.arc.as_deref(),
        built.prefix.as_deref(),
        head.season,
    );
    build_video_result(head, built, search_title, groups, langs)
}
