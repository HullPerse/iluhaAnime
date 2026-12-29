import { createLruCache } from "@hullperse/hp_utils/lruCache";

import { RELEASE_CODEC_TOKENS, TRUSTED_RELEASE_GROUPS } from "@/config/search/query.config";
import { detectLanguages } from "@/lib/search/search.format.utils";
import type { ReleaseInfo } from "@/types/search/query";

const RELEASE_CACHE = createLruCache<string, ReleaseInfo>(500);
const CURRENT_YEAR = new Date().getFullYear() + 1;

const RESOLUTION_RE = /\b(2160p|4k|uhd|1080p|1080i|720p|480p|360p)\b/i;
const DIMENSION_RE = /\b(\d{3,4})x(\d{3,4})\b/i;
const SOURCE_RE =
  /\b(web[\s-]?dl|webdl|webrip|bluray|blu[\s-]?ray|bdrip|bdremux|remux|hdtv|dvdrip|hdcam|camrip|cam|telesync|telecine|hdts|ts)\b/i;
const CAM_RE = /\b(hdcam|camrip|cam|telesync|telecine|hdts|ts)\b/i;
const CODEC_RE = /\b(x[\s.]?264|h[\s.]?264|avc|x[\s.]?265|h[\s.]?265|hevc|av1|xvid)\b/i;
const HDR_RE = /\b(hdr10\+?|hdr|hlg)\b/i;
const DV_RE = /\b(dv|dovi|dolby\s?vision)\b/i;
const PACK_RE =
  /\b(batch|complete|pack|collection|seasons?\s+\d+\s*[-~]\s*\d+)\b|\b\d{1,2}\s*[-~]\s*\d{2,3}\b/i;
const YEAR_WORD_RE = /\b(19\d{2}|20\d{2})\b/g;
const SEASON_S_RE = /\bs\s?(\d{1,2})(?!\d)/i;
const SEASON_WORD_RE = /\bseason\s*(\d{1,2})(?!\d)\b/i;
const EPISODE_SE_RE = /\bs\d{1,2}\s?e(\d{1,4})\b/i;
const EPISODE_WORD_RE = /\b(?:ep|episode)\s?\.?\s?(\d{1,4})\b/i;
const EPISODE_DASH_RE = /(?:^|\s)-\s(\d{1,4})(?:\s|$|\[|\()/;
const GROUP_BRACKET_RE = /[[【]([^\]】]{2,40})[\]】]/g;
const TRAILING_GROUP_RE = /-([A-Za-z][A-Za-z0-9]{1,19})$/;
const AUDIO_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bdual\s?audio\b/i, "dual"],
  [/\btruehd\b/i, "truehd"],
  [/\bdts[\s-]?hd\b/i, "dts-hd"],
  [/\bdts\b/i, "dts"],
  [/\beac3\b/i, "eac3"],
  [/\bac3\b/i, "ac3"],
  [/\bddp\b/i, "ddp"],
  [/\baac\b/i, "aac"],
  [/\bflac\b/i, "flac"],
  [/\batmos\b/i, "atmos"],
  [/\bopus\b/i, "opus"],
  [/\bmp3\b/i, "mp3"],
];

function normalizeReleaseTitle(title: string): string {
  return title.toLowerCase().replaceAll(/[._]+/g, " ").replaceAll(/\s+/g, " ").trim();
}

function parseResolution(lower: string, spaced: string): string | null {
  const match = RESOLUTION_RE.exec(lower);

  if (match) {
    const raw = match[1]?.toLowerCase() ?? "";

    if (raw === "4k" || raw === "uhd") return "2160p";
    if (raw === "1080i") return "1080p";

    return raw;
  }
  const dims = DIMENSION_RE.exec(spaced);

  if (!dims) return null;
  const height = Number(dims[2]);

  if (height >= 2000) return "2160p";
  if (height >= 1000) return "1080p";
  if (height >= 700) return "720p";
  if (height >= 460) return "480p";

  return "360p";
}

const WEB_SOURCES = new Set(["webdl", "webrip"]);
const CAM_SOURCES = new Set(["hdcam", "camrip", "cam", "telesync", "telecine", "hdts", "ts"]);

function parseSource(spaced: string): string | null {
  const match = SOURCE_RE.exec(spaced);

  if (!match) return null;
  const token = match[1]?.toLowerCase() ?? "";
  const compact = token.replaceAll(" ", "");

  if (compact === "remux" || compact === "bdremux") return "remux";
  if (WEB_SOURCES.has(compact)) return "web-dl";
  if (compact.startsWith("blu") || compact === "bdrip") return "bluray";
  if (CAM_SOURCES.has(compact)) return "cam";

  return compact;
}

function parseCodes(spaced: string): string[] {
  const codes: string[] = [];
  const re = new RegExp(CODEC_RE.source, "gi");
  let match: RegExpExecArray | null;

  while ((match = re.exec(spaced)) !== null) {
    const token = (match[1] ?? "").toLowerCase().replaceAll(/[\s.]/g, "");
    const canonical = RELEASE_CODEC_TOKENS[token];

    if (canonical && !codes.includes(canonical)) codes.push(canonical);
  }

  return codes;
}

function parseAudio(raw: string): string[] {
  const audio: string[] = [];

  for (const [pattern, value] of AUDIO_WORDS) {
    if (pattern.test(raw) && !audio.includes(value)) audio.push(value);
  }

  return audio;
}

function parseLanguages(title: string, raw: string): string[] {
  const languages = new Set<string>();
  const detected = detectLanguages(title);

  for (const language of detected) {
    languages.add(normalizeLanguage(language.code.toLowerCase()));
  }

  if (/\b(jpn|japanese)\b/i.test(raw)) languages.add("jp");
  if (/\b(eng|english)\b/i.test(raw)) languages.add("en");
  if (/\b(rus|russian)\b|\[рус\]/i.test(raw)) languages.add("ru");
  if (/\bmulti(?:sub)?\b/i.test(raw)) languages.add("multi");

  return [...languages].filter(Boolean);
}

function normalizeLanguage(code: string): string {
  if (code === "jpn" || code === "jap" || code === "jp") return "jp";
  if (code === "eng" || code === "en") return "en";
  if (code === "rus" || code === "ru") return "ru";
  if (code === "ger") return "de";
  if (code === "fre") return "fr";
  if (code === "chi") return "zh";

  return code;
}

function parseYear(raw: string): number | null {
  const re = new RegExp(YEAR_WORD_RE.source, "g");
  let match: RegExpExecArray | null;

  while ((match = re.exec(raw)) !== null) {
    const year = Number(match[1]);

    if (year >= 1900 && year <= CURRENT_YEAR) return year;
  }

  return null;
}

function parseSeason(spaced: string): number | null {
  const compact = SEASON_S_RE.exec(spaced);

  if (compact) return Number(compact[1]);
  const word = SEASON_WORD_RE.exec(spaced);

  return word ? Number(word[1]) : null;
}

function parseEpisode(spaced: string): number | null {
  const seasonEpisode = EPISODE_SE_RE.exec(spaced);

  if (seasonEpisode) return Number(seasonEpisode[1]);
  const word = EPISODE_WORD_RE.exec(spaced);

  if (word) return Number(word[1]);
  const dash = EPISODE_DASH_RE.exec(spaced);

  return dash ? Number(dash[1]) : null;
}

function looksLikeReleaseTag(value: string): boolean {
  const lower = value.toLowerCase().trim();
  const compact = lower.replaceAll(/[\s.]/g, "");

  return (
    /^\d{3,4}p$/i.test(lower) ||
    /^(4k|uhd|hevc|x264|x265|h264|h265|av1|flac|aac|dual|multi|batch|complete|trusted|hdr|dv)$/i.test(
      compact,
    ) ||
    /^\d+$/.test(lower) ||
    RELEASE_CODEC_TOKENS[compact] !== undefined ||
    SOURCE_RE.test(lower) ||
    AUDIO_WORDS.some(([pattern]) => pattern.test(lower))
  );
}

function parseGroup(title: string): string | null {
  const re = new RegExp(GROUP_BRACKET_RE.source, "g");
  let match: RegExpExecArray | null;

  while ((match = re.exec(title)) !== null) {
    const value = match[1]?.trim();

    if (value && !looksLikeReleaseTag(value)) return value;
  }
  const trailing = TRAILING_GROUP_RE.exec(title.trim());
  const candidate = trailing?.[1]?.trim();

  if (candidate && !looksLikeReleaseTag(candidate)) return candidate;

  return null;
}

function parseReleaseUncached(title: string): ReleaseInfo {
  const lower = title.toLowerCase();
  const spaced = normalizeReleaseTitle(title);
  const resolution = parseResolution(lower, spaced);
  const source = parseSource(spaced);
  const cam = CAM_RE.test(spaced);
  const group = parseGroup(title);
  const trusted =
    /\btrusted\b/i.test(lower) ||
    (group !== null && TRUSTED_RELEASE_GROUPS.has(group.toLowerCase()));

  return {
    resolution,
    source,
    codecs: parseCodes(spaced),
    audio: parseAudio(spaced),
    languages: parseLanguages(title, lower),
    hdr: HDR_RE.test(lower),
    dv: DV_RE.test(spaced),
    cam,
    pack: PACK_RE.test(spaced),
    trusted,
    year: parseYear(spaced),
    season: parseSeason(spaced),
    episode: parseEpisode(spaced),
    group,
  };
}

export function parseReleaseInfo(title: string): ReleaseInfo {
  const cached = RELEASE_CACHE.get(title);

  if (cached) return cached;
  const info = parseReleaseUncached(title);

  RELEASE_CACHE.set(title, info);

  return info;
}
