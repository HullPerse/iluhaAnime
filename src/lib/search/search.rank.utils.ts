import { normalizeSearchText } from "@hullperse/hp_utils/normalize";

import {
  RESOLUTION_BOOST,
  SEARCH_QUERY_STOPWORDS,
  SEARCH_RANKING,
} from "@/config/search/query.config";
import { parseReleaseInfo } from "@/lib/search/release.parse.utils";
import type { ParsedSearchQuery, ReleaseInfo } from "@/types/search/query";
import type { Anime } from "@/types/torrent/torrent";

function isYearLike(value: number): boolean {
  return Number.isInteger(value) && value >= 1900 && value <= 2100;
}

function scoreTerms(terms: readonly string[], info: ReleaseInfo, normalizedTitle: string): number {
  const targetWords = normalizedTitle.split(" ").filter((word) => word.length > 0);
  const words = new Set(targetWords);
  let score = 0;

  for (const raw of terms) {
    const term = normalizeSearchText(raw);

    if (!term || SEARCH_QUERY_STOPWORDS.has(term)) continue;

    if (words.has(term)) {
      score += SEARCH_RANKING.termExact;
      continue;
    }
    if (targetWords.some((word) => word.startsWith(term))) {
      score += SEARCH_RANKING.termPrefix;
      continue;
    }
    if (normalizedTitle.includes(term)) {
      score += SEARCH_RANKING.termIncludes;
      continue;
    }

    const year = Number(term);

    if (isYearLike(year) && info.year === year) {
      score += SEARCH_RANKING.yearMatch;
      continue;
    }

    score += SEARCH_RANKING.termMissing;
  }

  return score;
}

function scoreSeeders(seeders: number): number {
  if (seeders <= 0) return -SEARCH_RANKING.deadPenalty;

  return Math.min(SEARCH_RANKING.seederCap, Math.log2(seeders + 1) * SEARCH_RANKING.seederLogScale);
}

export function scoreAnimeRelease(item: Anime, query?: ParsedSearchQuery): number {
  const info = parseReleaseInfo(item.title);
  const normalizedTitle = normalizeSearchText(item.title);
  let score = scoreSeeders(item.seeders);

  if (info.resolution !== null) {
    score += RESOLUTION_BOOST[info.resolution] ?? 0;
  }
  if (info.cam) score -= SEARCH_RANKING.camPenalty;

  if (query) {
    score += scoreTerms(query.terms, info, normalizedTitle);
  }

  return score;
}
