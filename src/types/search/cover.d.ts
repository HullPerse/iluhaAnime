import type { CoverCandidate, CoverProfile } from "@/types/core/cover";

export interface CoverSnapshot {
  title: string;
  searchTitle: string;
  season?: number;
  year?: number;
  kind: string;
  arc?: string;
  altTitles?: string[];
}

export interface CoverContext {
  parsedTitle: string;
  key: string;
  override: { id: number; coverUrl: string | null } | undefined;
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
