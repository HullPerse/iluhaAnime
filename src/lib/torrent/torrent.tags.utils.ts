import { createMatch } from "@hullperse/hp_utils/match";
import type { SearchFilters, Source } from "@/types/search/search";

import { parseSize } from "@/lib/search/search.format.utils";
import type { ParsedTorrentTags, TorrentTag, TorrentTagKey } from "@/types/torrent/torrent.tags";

const QUALITIES: Record<string, string> = {
  "2160p": "2160p",
  "4k": "2160p",
  "1080p": "1080p",
  "720p": "720p",
  "480p": "480p",
};

const CODECS: Record<string, string> = {
  hevc: "HEVC",
  x264: "x264",
  x265: "x265",
  av1: "AV1",
};

const LANGS = new Set([
  "ru",
  "en",
  "multi",
  "dual",
  "ar",
  "zh",
  "de",
  "fr",
  "jp",
  "ko",
  "pt",
  "es",
  "th",
  "vi",
]);

const SOURCES = new Set(["erai-raws", "rutracker", "nyaa", "nekobt", "sukebei"]);

const TOKEN_RE = /(\S+?)(>=|<=|!=|=|>|<)(\S+)/;

function splitTagToken(raw: string): { key: string; op: string; value: string } | null {
  const tokenMatch = TOKEN_RE.exec(raw);

  if (!tokenMatch) return null;
  const keyRaw = tokenMatch[1] ?? "";
  const op = tokenMatch[2] ?? "";
  const valueRaw = tokenMatch[3] ?? "";
  const value =
    valueRaw.startsWith('"') && valueRaw.endsWith('"') ? valueRaw.slice(1, -1) : valueRaw;
  const key = keyRaw.toLowerCase();

  if (!key || !value) return null;

  return { key, op, value };
}

export function findInvalidTorrentTag(query: string): { key: string; raw: string } | null {
  const tokenRe = /"[^"]*"|\S+/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(query)) !== null) {
    const raw = match[0];
    const split = splitTagToken(raw);

    if (!split || !KNOWN_TAG_KEYS.has(split.key)) continue;

    if (!validTag(split.key, split.op, split.value)) return { key: split.key, raw };
  }

  return null;
}

function parseSeeds(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const num = Number(value);

  return num >= 0 ? num : undefined;
}

function parseSizeMb(value: string): number | undefined {
  const bytes = parseSize(value);

  if (!bytes || bytes <= 0) return undefined;

  return bytes / 1_048_576;
}

const TAG_VALIDATORS: Record<string, (op: string, value: string) => boolean> = {
  quality: (op, value) => op === "=" && QUALITIES[value.toLowerCase()] !== undefined,
  codec: (op, value) => op === "=" && CODECS[value.toLowerCase()] !== undefined,
  lang: (op, value) => op === "=" && LANGS.has(value.toLowerCase()),
  seeds: (op, value) =>
    (op === ">=" || op === ">" || op === "=") && parseSeeds(value) !== undefined,
  size: (op, value) => op !== "!=" && parseSizeMb(value) !== undefined,
  source: (op, value) => op === "=" && SOURCES.has(value.toLowerCase()),
};

function validTag(key: string, op: string, value: string): TorrentTagKey | null {
  const validate = TAG_VALIDATORS[key];

  if (!validate || !validate(op, value)) return null;

  return key as TorrentTagKey;
}

const KNOWN_TAG_KEYS = new Set(Object.keys(TAG_VALIDATORS));

const getTagNormalizer = createMatch<TorrentTagKey>().exhaustive({
  quality: (value: string) => QUALITIES[value.toLowerCase()] ?? value,
  codec: (value: string) => CODECS[value.toLowerCase()] ?? value,
  lang: (value: string) => value.toLowerCase(),
  source: (value: string) => value.toLowerCase(),
  seeds: (value: string) => value,
  size: (value: string) => value,
});

function normalizeTagValue(tag: TorrentTag): string {
  return getTagNormalizer(tag.key)(tag.value);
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
      case "quality": {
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

      case "seeds": {
        const num = parseSeeds(value) ?? 0;
        filters.minSeeders = tag.op === ">" ? num + 1 : num;
        break;
      }

      case "size": {
        const mb = parseSizeMb(value) ?? 0;

        if (tag.op === "<" || tag.op === "<=") filters.sizeMax = mb;
        else if (tag.op === ">" || tag.op === ">=") filters.sizeMin = mb;
        else {
          filters.sizeMin = mb;
          filters.sizeMax = mb;
        }

        break;
      }

      case "source": {
        source = value as Source;
        break;
      }
    }
  }

  return { filters, source };
}

export function parseTorrentTags(query: string): ParsedTorrentTags {
  const tags: TorrentTag[] = [];
  const kept: string[] = [];
  const tokenRe = /"[^"]*"|\S+/g;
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
