import { AUDIO_EXTS, SUBTITLE_EXTS } from "../tokens/tokens.ts";
import { classifyMediaTokens, collectFields } from "./media.classify.ts";
import { extractSeason, extractTvSeason, isCountPair } from "./episode.ts";
import { parseSidecarSuffix, splitSidecarStem } from "../sidecar/sidecar.ts";
import { stripMediaExtension, tokenizeMediaName } from "./tokenize.ts";
import { resolveVideo } from "./video.ts";
import { absorbStrings } from "./video.title.ts";
import { createLruCache } from "../lru.cache/lru.cache.ts";
import type { DirContext, MediaFileParse } from "../types/player/media.d.ts";

const MAX_DIR_CONTEXT_CACHE = 8000;
const dirContextCache = createLruCache<string, DirContext>(MAX_DIR_CONTEXT_CACHE);

const MAX_RESOLVE_CACHE = 4096;
const resolveCache = createLruCache<string, MediaFileParse>(MAX_RESOLVE_CACHE);

function resolveVideoCached(ctx: DirContext, dirRaw: string, stem: string): MediaFileParse {
  const key = `${dirRaw}\0${stem}`;
  const cached = resolveCache.get(key);
  if (cached !== undefined) return cached;
  const result = resolveVideo(ctx, dirRaw, stem);
  resolveCache.set(key, result);

  return result;
}

function splitDir(dir: string | null): string[] {
  if (!dir) return [];

  return dir.split(/[\\/]/).filter((part) => part.length > 0);
}

const ROOT_NAMES = new Set(["anime", "movies"]);

interface DirPart {
  titleWords: string[];
  season?: number;
  ofTotal?: number;
  subs: string[];
  subVariant?: string;
  year?: number;
  source?: string;
  service?: string;
  codec?: string;
  resolution?: string;
  groups: string[];
  langs: string[];
  special: boolean;
}

function analyzeSegment(segment: string): DirPart {
  const tokens = classifyMediaTokens(tokenizeMediaName(segment));
  const seasonHit = extractSeason(tokens);
  const consumed = new Set(seasonHit.consumed);
  let season = seasonHit.season > 0 ? seasonHit.season : undefined;
  if (season === undefined) {
    const tvHit = extractTvSeason(tokens, consumed);
    if (tvHit) season = tvHit.season;
  }
  let ofTotal: number | undefined;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens.at(index);
    if (!token || token.kind !== "episode" || !/^\d{1,3}$/.test(token.value)) continue;
    if (!isCountPair(tokens, index)) continue;
    const total = tokens.at(index + 2);
    if (total) ofTotal = Number.parseInt(total.value, 10);
  }
  const bag = collectFields(tokens, consumed);
  const titleWords = tokens.filter((token) => token.kind === "title").map((token) => token.value);

  return {
    titleWords,
    season,
    ofTotal,
    subs: bag.subs,
    subVariant: bag.subVariant,
    year: bag.year,
    source: bag.source,
    service: bag.service,
    codec: bag.codec,
    resolution: bag.resolution,
    groups: bag.groups,
    langs: bag.langs,
    special: bag.special !== undefined,
  };
}

function mergeDirScalars(ctx: DirContext, part: DirPart): void {
  if (part.season !== undefined && ctx.season === undefined) ctx.season = part.season;
  if (part.ofTotal !== undefined && ctx.ofTotal === undefined) ctx.ofTotal = part.ofTotal;
  if (part.subVariant !== undefined && ctx.subVariant === undefined) {
    ctx.subVariant = part.subVariant;
  }
  if (part.year !== undefined && ctx.year === undefined) ctx.year = part.year;
  if (part.source !== undefined && ctx.source === undefined) ctx.source = part.source;
  if (part.service !== undefined && ctx.service === undefined) ctx.service = part.service;
  if (part.codec !== undefined && ctx.codec === undefined) ctx.codec = part.codec;
  if (part.resolution !== undefined && ctx.resolution === undefined) {
    ctx.resolution = part.resolution;
  }
}

function mergeDirPart(ctx: DirContext, part: DirPart): void {
  mergeDirScalars(ctx, part);
  if (part.special) ctx.hasSpecial = true;
  absorbStrings(ctx.groups, part.groups);
  absorbStrings(ctx.langs, part.langs);
  absorbStrings(ctx.subs, part.subs);
}

function analyzeDir(segments: string[]): DirContext {
  const ctx: DirContext = {
    titleWords: [],
    groups: [],
    langs: [],
    subs: [],
    hasMovieRoot: false,
    hasSpecial: false,
  };
  let bestScore = 0;
  for (const segment of segments) {
    if (ROOT_NAMES.has(segment.toLowerCase())) {
      if (segment.toLowerCase() === "movies") ctx.hasMovieRoot = true;
      continue;
    }
    const part = analyzeSegment(segment);
    mergeDirPart(ctx, part);
    if (part.titleWords.length >= bestScore && part.titleWords.length > 0) {
      bestScore = part.titleWords.length;
      ctx.titleWords = part.titleWords;
    }
  }

  return ctx;
}

function getDirContext(dirRaw: string): DirContext {
  const cached = dirContextCache.get(dirRaw);
  if (cached !== undefined) return cached;
  const ctx = analyzeDir(splitDir(dirRaw));
  dirContextCache.set(dirRaw, ctx);

  return ctx;
}

function resolveSidecar(dirRaw: string, stem: string, ext: string): MediaFileParse {
  const ctx = getDirContext(dirRaw);
  const { base, suffix } = splitSidecarStem(stem);
  const kind = SUBTITLE_EXTS.includes(ext) ? "subs" : "audio";
  const baseParsed = resolveVideo(ctx, dirRaw, base);
  const sidecar = parseSidecarSuffix(suffix, kind, ctx.langs);
  if (!sidecar.studio && suffix === null) {
    const parent = dirRaw.split(/[\\/]/).at(-1) ?? "";
    if (/(sound|subs)/i.test(parent)) {
      const bracket = /\[[^\]]+\]/.exec(parent);
      if (bracket) sidecar.studio = bracket[0].slice(1, -1);
    }
  }
  if (sidecar.lang.length === 0 && baseParsed.lang.length > 0) {
    sidecar.lang = baseParsed.lang;
  }

  return { ...baseParsed, sidecar };
}

/** Resolves a file name and its folder into a parsed media record. */
export function resolveMediaFile(dir: string | null, file: string): MediaFileParse {
  const { stem, ext } = stripMediaExtension(file);
  const dirRaw = splitDir(dir).join("/");
  if (ext && (SUBTITLE_EXTS.includes(ext) || AUDIO_EXTS.includes(ext))) {
    return resolveSidecar(dirRaw, stem, ext);
  }
  const ctx = getDirContext(dirRaw);

  return resolveVideoCached(ctx, dirRaw, stem);
}

/** Clears the resolve cache; folder contexts are pure and stay bounded by the LRU limit. */
export function clearResolveCache(): void {
  resolveCache.clear();
}
