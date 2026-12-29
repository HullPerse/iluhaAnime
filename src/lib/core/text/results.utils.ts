import { createMatch } from "@hullperse/hp_utils/match";
import type { ParsedSearchQuery } from "@/types/search/query";
import type { SearchFilters, SortDirection, SortKey } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

import {
  parseReleaseDate,
  parseSize,
  qualityMatch,
  detectLanguages,
} from "@/lib/search/search.format.utils";
import { parseReleaseInfo } from "@/lib/search/release.parse.utils";
import { matchesSearchQuery } from "@/lib/search/release.match.utils";
import { scoreAnimeRelease } from "@/lib/search/search.rank.utils";

export function getVisibleSources<T extends string>(
  visibleSources: string[],
  sourceInfos: { value: T; label: string; nsfw?: boolean }[],
): { value: T; label: string }[] {
  const visibleSet = new Set(visibleSources);

  return sourceInfos
    .filter((s) => visibleSet.has(s.value))
    .map((s) => ({
      label: s.nsfw ? `${s.label} [NSFW]` : s.label,
      value: s.value,
    }));
}

const getSortComparator = createMatch<SortKey>().exhaustive({
  seeders: (a: Anime, b: Anime) => a.seeders - b.seeders,
  leechers: (a: Anime, b: Anime) => a.leechers - b.leechers,
  size: (a: Anime, b: Anime) => parseSize(a.size) - parseSize(b.size),
  date: (a: Anime, b: Anime) => parseReleaseDate(a.date) - parseReleaseDate(b.date),
  relevance: (a: Anime, b: Anime) => a.seeders - b.seeders,
});

export function sortAnimeResults(
  data: Anime[] | undefined,
  sortKey: SortKey,
  direction: SortDirection,
  query?: ParsedSearchQuery,
): Anime[] | undefined {
  if (!data) return undefined;
  const multiplier = direction === "asc" ? 1 : -1;
  const compare = getSortComparator(sortKey);
  const entries = data.map((item, index) => ({
    item,
    index,
    score: scoreAnimeRelease(item, query),
  }));

  entries.sort((a, b) => {
    if (sortKey === "relevance") {
      const scoreDiff = (a.score - b.score) * multiplier;

      if (scoreDiff !== 0) return scoreDiff;
    } else {
      const primary = compare(a.item, b.item) * multiplier;

      if (primary !== 0) return primary;
    }
    if (a.score !== b.score) return b.score - a.score;
    if (a.item.seeders !== b.item.seeders) return b.item.seeders - a.item.seeders;

    return a.index - b.index;
  });

  return entries.map((entry) => entry.item);
}

function passesSeeders(item: Anime, minSeeders: number): boolean {
  return !(minSeeders > 0 && item.seeders < minSeeders);
}

function passesMagnet(item: Anime, hasMagnet: boolean): boolean {
  return !(hasMagnet && !item.magnet);
}

function passesQuality(item: Anime, quality: string): boolean {
  return quality === "all" || qualityMatch(item.title, quality);
}

function passesLanguage(item: Anime, language: string): boolean {
  if (language === "all") return true;
  const langs = detectLanguages(item.title).map((l) => l.code.toLowerCase());

  return langs.includes(language);
}

function passesSize(item: Anime, sizeMin: number, sizeMax: number): boolean {
  if (sizeMin <= 0 && sizeMax <= 0) return true;
  const bytes = parseSize(item.size);
  const minBytes = sizeMin * 1_048_576;
  const maxBytes = sizeMax > 0 ? sizeMax * 1_048_576 : Infinity;

  return bytes >= minBytes && bytes <= maxBytes;
}

function passesCodec(item: Anime, codec: string): boolean {
  if (codec === "all") return true;
  const lower = item.title.toLowerCase();

  return lower.includes(codec.toLowerCase());
}

function passesQuery(item: Anime, query: ParsedSearchQuery | undefined): boolean {
  if (!query) return true;
  if (query.operators.length === 0 && query.excluded.length === 0) return true;

  return matchesSearchQuery(item, parseReleaseInfo(item.title), query);
}

export function filterAnimeResults(
  data: Anime[] | undefined,
  filters: SearchFilters,
  query?: ParsedSearchQuery,
): Anime[] | undefined {
  if (!data) return undefined;

  return data.filter(
    (item) =>
      passesSeeders(item, filters.minSeeders) &&
      passesMagnet(item, filters.hasMagnet) &&
      passesQuality(item, filters.quality) &&
      passesLanguage(item, filters.language) &&
      passesSize(item, filters.sizeMin, filters.sizeMax) &&
      passesCodec(item, filters.codec) &&
      passesQuery(item, query),
  );
}

function magnetInfoHash(magnet: string): string | null {
  const match = /xt=urn:btih:([a-z0-9]+)/i.exec(magnet);

  return match?.[1]?.toLowerCase() ?? null;
}

function dedupKey(item: Anime): string {
  const hash = magnetInfoHash(item.magnet);

  if (hash) return `hash:${hash}`;

  return `title:${item.title.toLowerCase().replace(/\s+/g, " ")}|${item.size}`;
}

function preferResult(candidate: Anime, current: Anime, query?: ParsedSearchQuery): boolean {
  const candidateScore = scoreAnimeRelease(candidate, query);
  const currentScore = scoreAnimeRelease(current, query);

  if (candidateScore !== currentScore) return candidateScore > currentScore;

  return candidate.seeders > current.seeders;
}

export function dedupAnimeResults(
  data: Anime[] | undefined,
  query?: ParsedSearchQuery,
): Anime[] | undefined {
  if (!data) return undefined;
  const best = new Map<string, Anime>();

  for (const item of data) {
    const key = dedupKey(item);
    const current = best.get(key);

    if (!current || preferResult(item, current, query)) best.set(key, item);
  }

  return [...best.values()];
}

export function getLanguageColors(): Record<string, string> {
  return {
    dual: "bg-dual text-white",
    en: "bg-secondary text-title-text",
    multi: "bg-multi text-white",
    ru: "bg-secondary text-title-text",
  };
}
