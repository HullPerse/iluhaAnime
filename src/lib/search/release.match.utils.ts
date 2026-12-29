import { normalizeSearchText } from "@hullperse/hp_utils/normalize";

import { QUERY_AUDIO_VALUES, RESOLUTION_ALIASES } from "@/config/search/query.config";
import { parseSize } from "@/lib/search/search.format.utils";
import type { ParsedSearchQuery, QueryOperator, ReleaseInfo } from "@/types/search/query";
import type { Anime } from "@/types/torrent/torrent";
import type { TorrentTagKey } from "@/types/torrent/torrent.tags";

function compareNumber(actual: number, op: string, expected: number): boolean {
  if (op === ">") return actual > expected;
  if (op === ">=") return actual >= expected;
  if (op === "<") return actual < expected;
  if (op === "<=") return actual <= expected;

  return actual === expected;
}

function resolutionMatches(info: ReleaseInfo, value: string): boolean {
  const target = RESOLUTION_ALIASES[value] ?? value;

  return info.resolution === target;
}

function codecMatches(info: ReleaseInfo, title: string, value: string): boolean {
  const target = value.toLowerCase();

  if (target === "hevc" || target === "x265" || target === "h265") {
    return info.codecs.includes("x265") || /\b(hevc|x265|h265)\b/i.test(title);
  }
  if (target === "x264" || target === "h264" || target === "avc") {
    return info.codecs.includes("x264") || /\b(x264|h264|avc)\b/i.test(title);
  }
  if (target === "av1") {
    return info.codecs.includes("av1") || /\bav1\b/i.test(title);
  }

  return title.toLowerCase().includes(target);
}

function languageMatches(info: ReleaseInfo, value: string): boolean {
  if (value === "jp" || value === "jpn") return info.languages.includes("jp");
  if (value === "en" || value === "eng") return info.languages.includes("en");
  if (value === "ru" || value === "rus") return info.languages.includes("ru");

  return info.languages.includes(value);
}

function audioMatches(info: ReleaseInfo, lowerTitle: string, value: string): boolean {
  const normalized = QUERY_AUDIO_VALUES[value] ?? value;

  if (normalized === "jpn") return languageMatches(info, "jp");
  if (normalized === "eng") return languageMatches(info, "en");
  if (normalized === "rus") return languageMatches(info, "ru");
  if (info.audio.includes(normalized)) return true;

  return lowerTitle.includes(normalized);
}

function flagMatches(info: ReleaseInfo, value: string): boolean {
  if (value === "trusted") return info.trusted;
  if (value === "hdr") return info.hdr;
  if (value === "dv") return info.dv;
  if (value === "pack") return info.pack;

  return false;
}

function sizeMatches(item: Anime, operator: QueryOperator, value: string): boolean {
  const expected = parseSize(value);

  if (expected <= 0) return false;

  return compareNumber(parseSize(item.size), operator.op, expected);
}

function numberFieldMatches(field: number | null, operator: QueryOperator, value: string): boolean {
  if (field === null) return false;

  return compareNumber(field, operator.op, Number(value));
}

function groupMatches(info: ReleaseInfo, lowerTitle: string, value: string): boolean {
  return info.group?.toLowerCase() === value || lowerTitle.includes(value);
}

const MATCHERS: Record<
  TorrentTagKey,
  (
    item: Anime,
    info: ReleaseInfo,
    operator: QueryOperator,
    lowerTitle: string,
    value: string,
  ) => boolean
> = {
  quality: (_item, info, _operator, _lowerTitle, value) => resolutionMatches(info, value),
  res: (_item, info, _operator, _lowerTitle, value) => resolutionMatches(info, value),
  codec: (_item, info, _operator, _lowerTitle, value) => codecMatches(info, _lowerTitle, value),
  lang: (_item, info, _operator, _lowerTitle, value) => languageMatches(info, value),
  seeds: (item, _info, operator, _lowerTitle, value) =>
    compareNumber(item.seeders, operator.op, Number(value)),
  seeders: (item, _info, operator, _lowerTitle, value) =>
    compareNumber(item.seeders, operator.op, Number(value)),
  size: (item, _info, operator, _lowerTitle, value) => sizeMatches(item, operator, value),
  source: () => true,
  is: (_item, info, _operator, _lowerTitle, value) => flagMatches(info, value),
  year: (_item, info, operator, _lowerTitle, value) =>
    numberFieldMatches(info.year, operator, value),
  season: (_item, info, operator, _lowerTitle, value) =>
    numberFieldMatches(info.season, operator, value),
  ep: (_item, info, operator, _lowerTitle, value) =>
    numberFieldMatches(info.episode, operator, value),
  group: (_item, info, _operator, lowerTitle, value) => groupMatches(info, lowerTitle, value),
  audio: (_item, info, _operator, lowerTitle, value) => audioMatches(info, lowerTitle, value),
};

export function matchesSearchQuery(
  item: Anime,
  info: ReleaseInfo,
  parsed: ParsedSearchQuery,
): boolean {
  if (parsed.operators.length === 0 && parsed.excluded.length === 0) return true;
  const lowerTitle = item.title.toLowerCase();
  const normalizedTitle = normalizeSearchText(item.title);

  for (const term of parsed.excluded) {
    if (normalizedTitle.includes(normalizeSearchText(term))) return false;
  }

  for (const operator of parsed.operators) {
    const matcher = MATCHERS[operator.key];

    if (!matcher(item, info, operator, lowerTitle, operator.value.toLowerCase())) return false;
  }

  return true;
}
