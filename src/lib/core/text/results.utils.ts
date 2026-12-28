import { createMatch } from "@hullperse/hp_utils/match";
import type { SearchFilters, SortDirection, SortKey } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

import {
  parseReleaseDate,
  parseSize,
  qualityMatch,
  detectLanguages,
} from "@/lib/search/search.format.utils";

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
});

export function sortAnimeResults(
  data: Anime[] | undefined,
  sortKey: SortKey,
  direction: SortDirection,
): Anime[] | undefined {
  if (!data) return undefined;
  const multiplier = direction === "asc" ? 1 : -1;

  if (sortKey === "size") {
    return data
      .map((item) => ({ bytes: parseSize(item.size), item }))
      .sort((a, b) => (a.bytes - b.bytes) * multiplier)
      .map((entry) => entry.item);
  }

  const compare = getSortComparator(sortKey);

  return [...data].sort((a, b) => compare(a, b) * multiplier);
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
  const langs = detectLanguages(item.title).map((l) => l.code);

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

export function filterAnimeResults(
  data: Anime[] | undefined,
  filters: SearchFilters,
): Anime[] | undefined {
  if (!data) return undefined;

  return data.filter(
    (item) =>
      passesSeeders(item, filters.minSeeders) &&
      passesMagnet(item, filters.hasMagnet) &&
      passesQuality(item, filters.quality) &&
      passesLanguage(item, filters.language) &&
      passesSize(item, filters.sizeMin, filters.sizeMax) &&
      passesCodec(item, filters.codec),
  );
}

export function dedupAnimeResults(data: Anime[] | undefined): Anime[] | undefined {
  if (!data) return undefined;
  const best = new Map<string, Anime>();

  for (const item of data) {
    const key = `${item.title.toLowerCase().replace(/\s+/g, " ")}|${item.size}`;
    const current = best.get(key);

    if (!current || item.seeders > current.seeders) best.set(key, item);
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
