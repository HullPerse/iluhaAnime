use std::borrow::Cow;
use std::sync::Arc;

use crate::classify::{classify_media_tokens, collect_fields};
use crate::episode::{extract_season, extract_tv_season, is_count_pair};
use crate::lru::PairLru;
use crate::sidecar::{parse_sidecar_suffix, split_sidecar_stem};
use crate::text::{contains_ignore_ascii_case, digits_in_range, parse_digits};
use crate::title::absorb_strings;
use crate::tokenize::{strip_media_extension, tokenize_media_name};
use crate::tokens::SUBTITLE_EXTS;
use crate::types::{ClassifiedToken, DirContext, MediaFileParse, MediaSidecarKind, MediaTokenKind};
use crate::video::resolve_video;

pub struct MediaParser {
    pub(crate) parse_cache: PairLru<Arc<MediaFileParse>>,
    pub(crate) resolve_cache: PairLru<Arc<MediaFileParse>>,
    pub(crate) dir_cache: PairLru<Arc<DirContext>>,
    pub(crate) classify_cache: PairLru<Arc<Vec<ClassifiedToken>>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CacheStats {
    pub parse_entries: usize,
    pub parse_hits: u64,
    pub parse_misses: u64,
    pub parse_evictions: u64,
    pub resolve_entries: usize,
    pub resolve_hits: u64,
    pub resolve_misses: u64,
    pub resolve_evictions: u64,
    pub dir_entries: usize,
    pub dir_hits: u64,
    pub dir_misses: u64,
    pub dir_evictions: u64,
    pub classify_entries: usize,
    pub classify_hits: u64,
    pub classify_misses: u64,
    pub classify_evictions: u64,
}

impl Default for MediaParser {
    fn default() -> Self {
        Self::new()
    }
}

impl MediaParser {
    pub fn new() -> Self {
        Self::with_capacities(8000, 4096, 8000, 4096)
    }

    pub fn with_capacities(
        parse_capacity: usize,
        resolve_capacity: usize,
        dir_capacity: usize,
        classify_capacity: usize,
    ) -> Self {
        Self {
            parse_cache: PairLru::new(parse_capacity),
            resolve_cache: PairLru::new(resolve_capacity),
            dir_cache: PairLru::new(dir_capacity),
            classify_cache: PairLru::new(classify_capacity),
        }
    }

    pub fn clear_parse_cache(&mut self) {
        self.parse_cache.clear();
        self.resolve_cache.clear();
    }

    pub fn clear_all_caches(&mut self) {
        self.parse_cache.clear();
        self.resolve_cache.clear();
        self.dir_cache.clear();
        self.classify_cache.clear();
    }

    /// Mirrors the public TS `clearVideoCaches`: clears video token
    /// classification caches. Other Rust caches are handled separately.
    pub fn clear_video_caches(&mut self) {
        self.classify_cache.clear();
    }

    pub fn stats(&self) -> CacheStats {
        CacheStats {
            parse_entries: self.parse_cache.len(),
            parse_hits: self.parse_cache.hits(),
            parse_misses: self.parse_cache.misses(),
            parse_evictions: self.parse_cache.evictions(),
            resolve_entries: self.resolve_cache.len(),
            resolve_hits: self.resolve_cache.hits(),
            resolve_misses: self.resolve_cache.misses(),
            resolve_evictions: self.resolve_cache.evictions(),
            dir_entries: self.dir_cache.len(),
            dir_hits: self.dir_cache.hits(),
            dir_misses: self.dir_cache.misses(),
            dir_evictions: self.dir_cache.evictions(),
            classify_entries: self.classify_cache.len(),
            classify_hits: self.classify_cache.hits(),
            classify_misses: self.classify_cache.misses(),
            classify_evictions: self.classify_cache.evictions(),
        }
    }

    pub fn reset_stats(&mut self) {
        self.parse_cache.reset_stats();
        self.resolve_cache.reset_stats();
        self.dir_cache.reset_stats();
        self.classify_cache.reset_stats();
    }

    pub fn parse_file_shared(&mut self, dir: Option<&str>, file: &str) -> Arc<MediaFileParse> {
        let dir_key = dir.unwrap_or("");
        if let Some(cached) = self.parse_cache.get_cloned(dir_key, file) {
            return cached;
        }
        let parsed = self.resolve_media_file_shared(dir, file);
        self.parse_cache.set(dir_key, file, Arc::clone(&parsed));
        parsed
    }

    /// Returns the same folder season used by the resolver. The legacy leading
    /// episode layout omits it from the serialized result.
    pub fn directory_season(&mut self, dir: &str) -> Option<u32> {
        self.get_dir_context(&normalize_dir(Some(dir))).season
    }

    pub fn parse_file(&mut self, dir: Option<&str>, file: &str) -> MediaFileParse {
        (*self.parse_file_shared(dir, file)).clone()
    }

    pub fn parse_path_shared(&mut self, full_path: &str) -> Arc<MediaFileParse> {
        let cut = full_path
            .bytes()
            .rposition(|byte| byte == b'/' || byte == b'\\');
        let (dir_raw, file) = match cut {
            Some(cut) => {
                let prefix = &full_path[..cut];
                let dir = if prefix.is_empty() {
                    None
                } else {
                    Some(prefix)
                };
                (dir, &full_path[cut + 1..])
            }
            None => (None, full_path),
        };
        let dir_key = dir_raw.unwrap_or("");
        if let Some(cached) = self.parse_cache.get_cloned_normalized_slash(dir_key, file) {
            return cached;
        }
        let normalized_dir: Option<Cow<'_, str>> = match dir_raw {
            Some(raw) if raw.contains('\\') => Some(Cow::Owned(raw.replace('\\', "/"))),
            Some(raw) => Some(Cow::Borrowed(raw)),
            None => None,
        };
        let parsed = self.resolve_media_file_shared(normalized_dir.as_deref(), file);
        let first: Box<str> = match normalized_dir {
            Some(Cow::Owned(dir)) => dir.into_boxed_str(),
            Some(Cow::Borrowed(dir)) => dir.into(),
            None => "".into(),
        };
        self.parse_cache
            .set_owned(first, file.into(), Arc::clone(&parsed));
        parsed
    }

    pub fn parse_path(&mut self, full_path: &str) -> MediaFileParse {
        (*self.parse_path_shared(full_path)).clone()
    }

    pub fn resolve_media_file_shared(
        &mut self,
        dir: Option<&str>,
        file: &str,
    ) -> Arc<MediaFileParse> {
        let (stem, ext) = strip_media_extension(file);
        let dir_raw = normalize_dir(dir);
        if let Some(ext) = ext {
            if is_subtitle_or_audio_ext(ext) {
                let ctx = self.get_dir_context(&dir_raw);
                let parsed = self.resolve_sidecar(&dir_raw, stem, ext, &ctx);
                return Arc::new(parsed);
            }
        }
        let ctx = self.get_dir_context(&dir_raw);
        self.resolve_video_cached(&ctx, &dir_raw, stem)
    }

    fn resolve_sidecar(
        &mut self,
        dir_raw: &str,
        stem: &str,
        ext: &str,
        ctx: &Arc<DirContext>,
    ) -> MediaFileParse {
        let (base, suffix) = split_sidecar_stem(stem);
        let kind = if SUBTITLE_EXTS
            .iter()
            .any(|candidate| ext.eq_ignore_ascii_case(candidate))
        {
            MediaSidecarKind::Subs
        } else {
            MediaSidecarKind::Audio
        };
        let mut base_parsed = resolve_video(ctx, dir_raw, base, &mut self.classify_cache);
        let mut sidecar = parse_sidecar_suffix(suffix, kind, &ctx.langs);
        if sidecar.studio.is_none() && suffix.is_none() {
            let parent = dir_raw.split(['\\', '/']).next_back().unwrap_or("");
            if contains_ignore_ascii_case(parent, "sound")
                || contains_ignore_ascii_case(parent, "subs")
            {
                if let Some(studio) = first_bracket_content(parent) {
                    sidecar.studio = Some(studio.to_string());
                }
            }
        }
        if sidecar.lang.is_empty() && !base_parsed.lang.is_empty() {
            sidecar.lang = base_parsed.lang.clone();
        }
        base_parsed.sidecar = Some(sidecar);
        base_parsed
    }

    fn get_dir_context(&mut self, dir_raw: &str) -> Arc<DirContext> {
        if let Some(cached) = self.dir_cache.get_key_cloned(dir_raw) {
            return cached;
        }
        let segments = split_dir(Some(dir_raw));
        let ctx = Arc::new(analyze_dir(&segments));
        self.dir_cache.set_key(dir_raw, Arc::clone(&ctx));
        ctx
    }

    fn resolve_video_cached(
        &mut self,
        ctx: &Arc<DirContext>,
        dir_raw: &str,
        stem: &str,
    ) -> Arc<MediaFileParse> {
        if let Some(cached) = self.resolve_cache.get_cloned(dir_raw, stem) {
            return cached;
        }
        let parsed = Arc::new(resolve_video(ctx, dir_raw, stem, &mut self.classify_cache));
        self.resolve_cache.set(dir_raw, stem, Arc::clone(&parsed));
        parsed
    }
}

fn normalize_dir(dir: Option<&str>) -> Cow<'_, str> {
    let Some(dir) = dir else {
        return Cow::Borrowed("");
    };
    if dir.is_empty() {
        return Cow::Borrowed("");
    }
    if !dir.contains('\\') && !dir.contains("//") && !dir.starts_with('/') && !dir.ends_with('/') {
        return Cow::Borrowed(dir);
    }
    let parts: Vec<&str> = dir
        .split(['\\', '/'])
        .filter(|part| !part.is_empty())
        .collect();
    Cow::Owned(parts.join("/"))
}

fn split_dir(dir: Option<&str>) -> Vec<&str> {
    let Some(dir) = dir else {
        return Vec::new();
    };
    if dir.is_empty() {
        return Vec::new();
    }
    dir.split(['\\', '/'])
        .filter(|part| !part.is_empty())
        .collect()
}

fn is_subtitle_or_audio_ext(ext: &str) -> bool {
    if SUBTITLE_EXTS
        .iter()
        .any(|candidate| ext.eq_ignore_ascii_case(candidate))
    {
        return true;
    }
    crate::tokens::AUDIO_EXTS
        .iter()
        .any(|candidate| ext.eq_ignore_ascii_case(candidate))
}

fn first_bracket_content(parent: &str) -> Option<&str> {
    let bytes = parent.as_bytes();
    let mut index = 0usize;
    while index < bytes.len() {
        if bytes[index] != b'[' {
            index += 1;
            continue;
        }
        let close_rel = bytes[index + 1..].iter().position(|byte| *byte == b']')?;
        let close = index + 1 + close_rel;
        if close > index + 1 {
            return Some(&parent[index + 1..close]);
        }
        index += 1;
    }
    None
}

#[derive(Debug, Clone)]
struct DirPart {
    title_words: Vec<String>,
    season: Option<u32>,
    of_total: Option<u32>,
    subs: Vec<String>,
    sub_variant: Option<String>,
    year: Option<u32>,
    source: Option<String>,
    service: Option<String>,
    codec: Option<String>,
    resolution: Option<String>,
    groups: Vec<String>,
    langs: Vec<String>,
    special: bool,
}

fn analyze_segment(segment: &str) -> DirPart {
    let tokens = classify_media_tokens(tokenize_media_name(segment));
    let season_hit = extract_season(&tokens);
    let mut consumed = season_hit.consumed.clone();
    let mut season = if season_hit.season > 0 {
        Some(season_hit.season)
    } else {
        None
    };
    if season.is_none() {
        if let Some((tv_season, _variant)) = extract_tv_season(&tokens, &mut consumed) {
            season = Some(tv_season);
        }
    }
    let mut of_total: Option<u32> = None;
    for (index, token) in tokens.iter().enumerate() {
        if token.kind != MediaTokenKind::Episode || !digits_in_range(&token.value, 1, 3) {
            continue;
        }
        if !is_count_pair(&tokens, index) {
            continue;
        }
        if let Some(total) = tokens.get(index + 2) {
            of_total = Some(parse_digits(&total.value));
        }
    }
    let bag = collect_fields(&tokens, &mut consumed);
    let title_words = tokens
        .iter()
        .filter(|token| token.kind == MediaTokenKind::Title)
        .map(|token| token.value.clone())
        .collect();
    DirPart {
        title_words,
        season,
        of_total,
        subs: bag.subs,
        sub_variant: bag.sub_variant,
        year: bag.year,
        source: bag.source,
        service: bag.service,
        codec: bag.codec,
        resolution: bag.resolution,
        groups: bag.groups,
        langs: bag.langs,
        special: bag.special.is_some(),
    }
}

fn merge_dir_scalars(ctx: &mut DirContext, part: &mut DirPart) {
    if ctx.season.is_none() {
        ctx.season = part.season.take();
    }
    if ctx.of_total.is_none() {
        ctx.of_total = part.of_total.take();
    }
    if ctx.sub_variant.is_none() {
        ctx.sub_variant = part.sub_variant.take();
    }
    if ctx.year.is_none() {
        ctx.year = part.year.take();
    }
    if ctx.source.is_none() {
        ctx.source = part.source.take();
    }
    if ctx.service.is_none() {
        ctx.service = part.service.take();
    }
    if ctx.codec.is_none() {
        ctx.codec = part.codec.take();
    }
    if ctx.resolution.is_none() {
        ctx.resolution = part.resolution.take();
    }
}

fn analyze_dir(segments: &[&str]) -> DirContext {
    let mut ctx = DirContext::default();
    let mut best_score = 0usize;
    for segment in segments {
        if segment.eq_ignore_ascii_case("anime") || segment.eq_ignore_ascii_case("movies") {
            if segment.eq_ignore_ascii_case("movies") {
                ctx.has_movie_root = true;
            }
            continue;
        }
        let mut part = analyze_segment(segment);
        let title_count = part.title_words.len();
        let special = part.special;
        merge_dir_scalars(&mut ctx, &mut part);
        if special {
            ctx.has_special = true;
        }
        absorb_strings(&mut ctx.groups, &part.groups);
        absorb_strings(&mut ctx.langs, &part.langs);
        absorb_strings(&mut ctx.subs, &part.subs);
        if title_count >= best_score && title_count > 0 {
            best_score = title_count;
            ctx.title_words = part.title_words;
        }
    }
    ctx
}

#[cfg(test)]
mod tests {
    use super::normalize_dir;

    #[test]
    fn normalize_dir_fast_path_matches_split_join() {
        let canonical = "D:/Fixture Library/Anime/Show";
        assert!(matches!(
            normalize_dir(Some(canonical)),
            std::borrow::Cow::Borrowed(_)
        ));
        assert_eq!(normalize_dir(Some(canonical)).as_ref(), canonical);
        assert_eq!(normalize_dir(Some("Show")).as_ref(), "Show");
        assert_eq!(
            normalize_dir(Some(r"D:\Anime\Show")).as_ref(),
            "D:/Anime/Show"
        );
        assert_eq!(
            normalize_dir(Some("/D:/Anime//Show/")).as_ref(),
            "D:/Anime/Show"
        );
        assert_eq!(
            normalize_dir(Some("D:/Anime//Show")).as_ref(),
            "D:/Anime/Show"
        );
        assert_eq!(normalize_dir(Some("")).as_ref(), "");
        assert_eq!(normalize_dir(None).as_ref(), "");
    }
}
