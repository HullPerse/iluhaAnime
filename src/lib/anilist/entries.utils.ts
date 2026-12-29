import { createMatch, DEFAULT } from "@hullperse/hp_utils/match";
import type { LocalMediaFilter } from "@/types/anilist/entries";
import { toLocaleKey } from "@/lib/locale/key.utils";
import type {
  AniListCollection,
  AniListEntry,
  AniListFilters,
  AniListSort,
  AniMedia,
} from "@/types/anilist/anilist";
import type { HexType } from "@/types/graphics/color";
import type { TranslationKey } from "@/types/core/i18n";
import type { EntryListInfo, EntryLookup } from "@/types/anilist/entries";

export function filterEntries(
  entries: AniListEntry[],
  searchTerms: string,
  global: boolean,
  filters?: AniListFilters,
  mediaFilter?: LocalMediaFilter | null,
) {
  return entries.filter((e) => {
    if (global) return true;

    if (!matchesText(e, searchTerms)) return false;

    if (filters && !matchesLocalFilters(e, filters)) return false;

    if (mediaFilter && !matchesMediaFilter(e, mediaFilter)) return false;

    return true;
  });
}

function matchesMediaFilter(entry: AniListEntry, filter: LocalMediaFilter): boolean {
  if (filter.kind === "tag") return entry.media.tags.includes(filter.value);

  return entry.media.studios.some(
    (studio) =>
      (filter.id != null && studio.id === filter.id) ||
      studio.name.toLowerCase() === filter.value.toLowerCase(),
  );
}

function matchesText(entry: AniListEntry, searchTerms: string): boolean {
  if (!searchTerms.trim()) return true;
  const query = searchTerms.toLowerCase();

  return (
    entry.media.title.toLowerCase().includes(query) ||
    entry.media.titles.some((t) => t.toLowerCase().includes(query))
  );
}

function rangeActive(range: [number, number]): boolean {
  return range[0] !== 0 || range[1] !== 0;
}

function entryYear(entry: AniListEntry): number | null {
  if (entry.media.season_year != null && Number.isFinite(entry.media.season_year)) {
    return entry.media.season_year;
  }

  const start = entry.media.start_date;

  if (!start) return null;
  const year = Number.parseInt(start.slice(0, 4), 10);

  return Number.isNaN(year) ? null : year;
}

function inRange(value: number | null, range: [number, number]): boolean {
  if (!rangeActive(range)) return true;

  if (value == null || !Number.isFinite(value)) return false;

  return value >= range[0] && value <= range[1];
}

function matchesLocalFilters(entry: AniListEntry, filters: AniListFilters): boolean {
  const media = entry.media;

  if (filters.genres.length > 0) {
    const genres = new Set(media.genres);

    if (!filters.genres.every((g) => genres.has(g))) return false;
  }

  if (filters.tags.length > 0) {
    const tags = new Set(media.tags);

    if (!filters.tags.every((t) => tags.has(t))) return false;
  }

  if (filters.format && media.format !== filters.format) return false;

  if (filters.status && media.status !== filters.status) return false;

  if (filters.season && media.season !== filters.season) return false;

  if (filters.seasonYear != null && media.season_year !== filters.seasonYear) return false;

  if (!inRange(entryYear(entry), filters.year)) return false;

  const condition = !inRange(
    media.media_type === "MANGA" ? (media.chapters ?? null) : media.episodes,
    filters.episodes,
  );

  if (condition) {
    return false;
  }

  if (!inRange(media.score, filters.score)) return false;

  return true;
}

const MEDIA_STATUS_RANK: Record<string, number> = {
  RELEASING: 0,
  FINISHED: 1,
  NOT_YET_RELEASED: 2,
  HIATUS: 3,
  CANCELLED: 4,
};

const getEntrySortValue = createMatch<AniListSort["key"]>().exhaustive<
  Record<AniListSort["key"], (entry: AniListEntry) => number | string | null>
>({
  progress: (entry) => entry.progress,
  score: (entry) => entry.media.score,
  myScore: (entry) => entry.score,
  title: (entry) => entry.media.title,
  completed: (entry) => entry.completed_at,
  release: (entry) => entry.media.start_date,
  status: (entry) => MEDIA_STATUS_RANK[entry.media.status] ?? null,
});

export function sortEntries(
  filtered: AniListEntry[],
  direction: AniListSort["dir"],
  method: AniListSort["key"],
): AniListEntry[] {
  const copy = [...filtered];
  const get = getEntrySortValue(method);
  copy.sort((x, y) => {
    const a = get(x);
    const b = get(y);
    const aMissing = a === null || a === undefined;
    const bMissing = b === null || b === undefined;

    if (aMissing && bMissing) return 0;

    if (aMissing) return 1;

    if (bMissing) return -1;
    const compared = typeof a === "string" ? a.localeCompare(b as string) : a - (b as number);

    return direction === "desc" ? -compared : compared;
  });

  return copy;
}

export function getSortingLabel(sort: string): TranslationKey {
  const labelMap: Record<string, TranslationKey> = {
    completed: "anilist.sort.completed",
    release: "anilist.sort.release",
    progress: "anilist.sort.progress",
    relevance: "anilist.sort.relevance",
    score: "anilist.sort.score",
    myScore: "anilist.sort.myScore",
    title: "anilist.sort.title",
    status: "anilist.sort.status",
    year: "anilist.sort.year",
  };

  return labelMap[sort] ?? toLocaleKey(sort);
}

const getStatusMapColor = createMatch({
  COMPLETED: "#4caf50",
  CURRENT: "#e6b800",
  WATCHING: "#e6b800",
  READING: "#e6b800",
  REWATCHING: "#9c27b0",
  REREADING: "#9c27b0",
  DROPPED: "#f44336",
  PAUSED: "#ff9800",
  PLANNING: "#2196f3",
  REPEATING: "#9c27b0",
  [DEFAULT]: "#888",
} satisfies Record<AniListEntry["list_status"], HexType> & { [DEFAULT]?: HexType });

export function getStatusColor(status: AniListEntry["list_status"]): HexType {
  return getStatusMapColor(status);
}

export function collectWatchedIds(lists: AniListCollection[]): Set<number> {
  const watchedIds = new Set<number>();

  for (const collection of lists) {
    for (const entry of collection.entries) {
      if (entry.list_status === "COMPLETED") watchedIds.add(entry.media.id);
    }
  }

  return watchedIds;
}

export function buildEntryLookup(lists: AniListCollection[]): EntryLookup {
  const map: EntryLookup = new Map();

  for (const list of lists) {
    for (const e of list.entries) {
      map.set(e.media.id, {
        list_status: e.list_status,
        progress: e.progress,
        score: e.score,
        created_at: e.created_at,
        updated_at: e.updated_at,
        completed_at: e.completed_at,
        started_at: e.started_at,
        notes: e.notes,
        repeat: e.repeat,
        private: e.private,
        hidden_from_status_lists: e.hidden_from_status_lists,
        custom_lists: e.custom_lists ?? [],
      });
    }
  }

  return map;
}

function toMs(stamp: number | null): number | null {
  return stamp != null && Number.isFinite(stamp) && stamp > 0 ? stamp * 1000 : null;
}

export function fuzzyDateToTime(value: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());

  if (!match) return null;

  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
}

export function isValidFuzzyDateInput(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());

  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const condition2 = year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1;

  if (condition2) return false;

  return day <= new Date(year, month, 0).getDate();
}

export function entryListTime(entry: EntryListInfo | undefined): number | null {
  if (!entry) return null;

  if (entry.list_status === "COMPLETED") {
    return (
      fuzzyDateToTime(entry.completed_at) ??
      fuzzyDateToTime(entry.started_at) ??
      toMs(entry.created_at) ??
      toMs(entry.updated_at)
    );
  }

  if (entry.list_status === "CURRENT") {
    return fuzzyDateToTime(entry.started_at) ?? toMs(entry.created_at) ?? toMs(entry.updated_at);
  }

  return toMs(entry.created_at) ?? toMs(entry.updated_at);
}

function emptyToNull<T>(value: T | null | undefined | ""): T | null {
  return value ? value : null;
}

function arrayToNull<T>(arr: T[]): T[] | null {
  return arr.length > 0 ? arr : null;
}

function rangeStartToNull(pair: [number, number]): number | null {
  return pair[0] > 0 || pair[1] > 0 ? pair[0] : null;
}

function rangeEndToNull(pair: [number, number]): number | null {
  return pair[0] > 0 || pair[1] > 0 ? pair[1] : null;
}

function singlePositiveToNull(pair: [number, number], index: 0 | 1): number | null {
  return pair[index] > 0 ? pair[index] : null;
}

export function searchFiltersToParams(
  filters: AniListFilters,
  query: string | null,
  perPage: number,
  maxPages: number,
) {
  return {
    adult: filters.adult ? null : false,
    country: emptyToNull(filters.country),
    episodesFrom: rangeStartToNull(filters.episodes),
    episodesTo: rangeEndToNull(filters.episodes),
    format: emptyToNull(filters.format),
    genres: arrayToNull(filters.genres),
    maxPages,
    perPage,
    query,
    scoreFrom: rangeStartToNull(filters.score),
    scoreTo: rangeEndToNull(filters.score),
    season: emptyToNull(filters.season),
    seasonYear: filters.seasonYear,
    sort: filters.sort ? [filters.sort] : null,
    source: emptyToNull(filters.source),
    status: emptyToNull(filters.status),
    tags: arrayToNull(filters.tags),
    yearFrom: singlePositiveToNull(filters.year, 0),
    yearTo: singlePositiveToNull(filters.year, 1),
  };
}

const MEDIA_COMPARATORS: Record<string, (a: AniMedia, b: AniMedia) => number> = {
  title: (a, b) => a.title.localeCompare(b.title),
  score: (a, b) => (a.score ?? 0) - (b.score ?? 0),
  year: (a, b) => (a.season_year ?? 0) - (b.season_year ?? 0),
};

export function sortAniMediaList(
  results: AniMedia[],
  key: string,
  dir: "asc" | "desc",
): AniMedia[] {
  if (key === "relevance") return results;
  const compare = MEDIA_COMPARATORS[key];

  return [...results].sort((a, b) => {
    const cmp = compare ? compare(a, b) : 0;

    return dir === "asc" ? cmp : -cmp;
  });
}
