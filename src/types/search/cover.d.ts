import type {
  CoverCandidate,
  CoverCorrectionsData,
  CoverParsed,
  CoverProfile,
  ResolvedCover,
} from "@/types/core/cover";
import type { SearchAnimeSuggestion } from "@/types/search/search";
import type { TorrentCoverMode } from "@/types/ui/settings";

export type CoverSnapshot = CoverParsed & Required<Pick<CoverParsed, "kind">>;

export interface CoverSharedData {
  overrides: CoverCorrectionsData["overrides"];
  rejections: CoverCorrectionsData["rejections"];
  aliases: CoverCorrectionsData["aliases"];
  animeIndex: readonly SearchAnimeSuggestion[];
  sourceProxies: Record<string, string>;
  coverMode: TorrentCoverMode;
  profileById: ReadonlyMap<number, CoverProfile>;
}

export interface CoverContext {
  parsedTitle: string;
  key: string;
  override: Pick<ResolvedCover, "id" | "coverUrl"> | undefined;
  rejected: ReadonlySet<number>;
  rejectedIds: number[] | undefined;
  learnedTitle: string | null;
  localTitle: string | null;
  trustedIds: ReadonlySet<number>;
  profileById: ReadonlyMap<number, CoverProfile>;
  snapshot: CoverSnapshot;
  pageUrl: string | null;
  isPage: boolean;
}

export interface CoverQueryStates {
  posterLoading: boolean;
  posterUrl: string | null;
  cascadeLoading: boolean;
  pickId: number | null;
  candidates: CoverCandidate[];
}
