import { createMatch } from "@hullperse/hp_utils/match";
import type { SearchFilters, Source } from "@/types/search/search";

import { parseSize } from "@/lib/search/search.format.utils";
import { isSearchSource } from "@/lib/search/search.route.utils";
import {
  QUERY_AUDIO_VALUES,
  QUERY_FLAG_VALUES,
  RESOLUTION_ALIASES,
} from "@/config/search/query.config";
import type { ParsedTorrentTags, TorrentTag, TorrentTagKey } from "@/types/torrent/torrent.tags";

const QUALITIES: Record<string, string> = {
  "2160p": "2160p",
  "4k": "2160p",
  uhd: "2160p",
  "1080p": "1080p",
  "1080i": "1080p",
  "720p": "720p",
  "480p": "480p",
  "360p": "360p",
};

const CODECS: Record<string, string> = {
  hevc: "HEVC",
  h265: "HEVC",
  x265: "x265",
  x264: "x264",
  h264: "x264",
  avc: "x264",
  av1: "AV1",
};

const LANG_ALIASES: Record<string, string> = {
  ru: "ru",
  rus: "ru",
  russian: "ru",
  en: "en",
  eng: "en",
  english: "en",
  multi: "multi",
  dual: "dual",
  ar: "ar",
  zh: "zh",
  de: "de",
  fr: "fr",
  jp: "jp",
  jpn: "jp",
  japanese: "jp",
  ko: "ko",
  pt: "pt",
  es: "es",
  th: "th",
  vi: "vi",
};

const LANGS = new Set(Object.keys(LANG_ALIASES));
const IS_FLAGS = new Set(QUERY_FLAG_VALUES);
const AUDIO = new Set(Object.keys(QUERY_AUDIO_VALUES));
const SOURCES = new Set(["erai-raws", "rutracker", "nyaa", "nekobt", "sukebei"]);
const COMPARE_OPS = new Set(["=", ">", ">=", "<", "<="]);
const GROUP_RE = /^[^\r\n:]{1,64}$/;
const TOKEN_RE = /\S*"[^"]*"\S*|\S+/g;
const TAG_SPLIT_RE = /^([^:=<>!\s]+)(>=|<=|!=|>|<|=|:)(.+)$/;
const INNER_OP_RE = /^(>=|<=|!=|>|<|=)(.+)$/;

function splitTagToken(raw: string): { key: string; op: string; value: string } | null {
  const tokenMatch = TAG_SPLIT_RE.exec(raw);

  if (!tokenMatch) return null;
  const keyRaw = tokenMatch[1] ?? "";
  const separator = tokenMatch[2] ?? "";
  let op = separator;
  let valueRaw = tokenMatch[3] ?? "";

  if (separator === ":") {
    const inner = INNER_OP_RE.exec(valueRaw);

    if (inner) {
      op = inner[1] ?? "=";
      valueRaw = inner[2] ?? "";
    } else {
      op = "=";
    }
  }
  const value =
    valueRaw.startsWith('"') && valueRaw.endsWith('"') ? valueRaw.slice(1, -1) : valueRaw;
  const key = keyRaw.toLowerCase();

  if (!key || !value) return null;

  return { key, op, value };
}

export function findInvalidTorrentTag(query: string): { key: string; raw: string } | null {
  const tokenRe = new RegExp(TOKEN_RE.source, "g");
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(query)) !== null) {
    const raw = match[0];
    const split = splitTagToken(raw);

    if (!split || !KNOWN_TAG_KEYS.has(split.key)) continue;

    if (!validTag(split.key, split.op, split.value)) return { key: split.key, raw };
  }

  return null;
}

function parseNumber(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const num = Number(value);

  return num >= 0 ? num : undefined;
}

function parseRangeNumber(value: string, max: number): number | undefined {
  const num = parseNumber(value);

  if (num === undefined || num < 1 || num > max) return undefined;

  return num;
}

function parseYear(value: string): number | undefined {
  const num = parseRangeNumber(value, 2100);

  if (num === undefined || num < 1900) return undefined;

  return num;
}

function parseSizeMb(value: string): number | undefined {
  const bytes = parseSize(value);

  if (!bytes || bytes <= 0) return undefined;

  return bytes / 1_048_576;
}

const TAG_VALIDATORS: Record<TorrentTagKey, (op: string, value: string) => boolean> = {
  quality: (op, value) => op === "=" && QUALITIES[value.toLowerCase()] !== undefined,
  res: (op, value) => op === "=" && QUALITIES[value.toLowerCase()] !== undefined,
  codec: (op, value) => op === "=" && CODECS[value.toLowerCase()] !== undefined,
  lang: (op, value) => op === "=" && LANGS.has(value.toLowerCase()),
  seeds: (op, value) => COMPARE_OPS.has(op) && parseNumber(value) !== undefined,
  seeders: (op, value) => COMPARE_OPS.has(op) && parseNumber(value) !== undefined,
  size: (op, value) => op !== "!=" && parseSizeMb(value) !== undefined,
  source: (op, value) => op === "=" && SOURCES.has(value.toLowerCase()),
  is: (op, value) => op === "=" && IS_FLAGS.has(value.toLowerCase()),
  year: (op, value) => COMPARE_OPS.has(op) && parseYear(value) !== undefined,
  season: (op, value) => COMPARE_OPS.has(op) && parseRangeNumber(value, 99) !== undefined,
  ep: (op, value) => COMPARE_OPS.has(op) && parseRangeNumber(value, 9999) !== undefined,
  group: (op, value) => op === "=" && GROUP_RE.test(value),
  audio: (op, value) => op === "=" && AUDIO.has(value.toLowerCase()),
};

const KNOWN_TAG_KEYS: ReadonlySet<string> = new Set(Object.keys(TAG_VALIDATORS));

function isTorrentTagKey(key: string): key is TorrentTagKey {
  return KNOWN_TAG_KEYS.has(key);
}

function validTag(key: string, op: string, value: string): TorrentTagKey | null {
  if (!isTorrentTagKey(key)) return null;

  return TAG_VALIDATORS[key](op, value) ? key : null;
}

const getTagNormalizer = createMatch<TorrentTagKey>().exhaustive({
  quality: (value: string) => RESOLUTION_ALIASES[value.toLowerCase()] ?? value,
  res: (value: string) => RESOLUTION_ALIASES[value.toLowerCase()] ?? value,
  codec: (value: string) => CODECS[value.toLowerCase()] ?? value,
  lang: (value: string) => LANG_ALIASES[value.toLowerCase()] ?? value.toLowerCase(),
  source: (value: string) => value.toLowerCase(),
  seeds: (value: string) => value,
  seeders: (value: string) => value,
  size: (value: string) => value,
  is: (value: string) => value.toLowerCase(),
  year: (value: string) => value,
  season: (value: string) => value,
  ep: (value: string) => value,
  group: (value: string) => value,
  audio: (value: string) => QUERY_AUDIO_VALUES[value.toLowerCase()] ?? value.toLowerCase(),
});

function normalizeTagValue(tag: TorrentTag): string {
  return getTagNormalizer(tag.key)(tag.value);
}

function applySeedersFilter(filters: Partial<SearchFilters>, op: string, value: string): void {
  const num = parseNumber(value);

  if (num === undefined) return;

  if (op === ">" || op === ">=") {
    filters.minSeeders = op === ">" ? num + 1 : num;
  } else if (op === "=") {
    filters.minSeeders = num;
  }
}

function applySizeFilter(filters: Partial<SearchFilters>, op: string, value: string): void {
  const mb = parseSizeMb(value) ?? 0;

  if (op === "<" || op === "<=") filters.sizeMax = mb;
  else if (op === ">" || op === ">=") filters.sizeMin = mb;
  else {
    filters.sizeMin = mb;
    filters.sizeMax = mb;
  }
}

export function torrentTagsToFilters(tags: TorrentTag[]): {
  filters: Partial<SearchFilters>;
  source: Source | null;
} {
  const filters: Partial<SearchFilters> = {};
  let source: Source | null = null;

  for (const tag of tags) {
    const value = normalizeTagValue(tag);

    switch (tag.key) {
      case "quality":
      case "res": {
        filters.quality = value;
        break;
      }

      case "codec": {
        filters.codec = value;
        break;
      }

      case "lang": {
        filters.language = value;
        break;
      }

      case "seeds":
      case "seeders": {
        applySeedersFilter(filters, tag.op, value);
        break;
      }

      case "size": {
        applySizeFilter(filters, tag.op, value);
        break;
      }

      case "source": {
        if (isSearchSource(value)) source = value;
        break;
      }

      case "is":
      case "year":
      case "season":
      case "ep":
      case "group":
      case "audio": {
        break;
      }
    }
  }

  return { filters, source };
}

export function parseTorrentTags(query: string): ParsedTorrentTags {
  const tags: TorrentTag[] = [];
  const kept: string[] = [];
  const tokenRe = new RegExp(TOKEN_RE.source, "g");
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(query)) !== null) {
    const raw = match[0];
    const split = splitTagToken(raw);

    if (!split) {
      kept.push(raw);
      continue;
    }

    const key = validTag(split.key, split.op, split.value);

    if (key && split.value) {
      tags.push({
        end: match.index + raw.length,
        key,
        op: split.op,
        raw,
        start: match.index,
        value: split.value,
      });
      continue;
    }

    kept.push(raw);
  }

  return { cleanQuery: kept.join(" ").trim(), tags };
}
