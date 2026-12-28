import type {
  CoverCandidate,
  CoverParsed,
  CoverProfile,
  ResolvedCover,
} from "@/types/core/cover";

export type CoverSnapshot = CoverParsed & Required<Pick<CoverParsed, "kind">>;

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
