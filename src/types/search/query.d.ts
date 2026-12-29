import type { SearchFilters, Source } from "@/types/search/search";
import type { TorrentTagKey } from "@/types/torrent/torrent.tags";

export interface QueryOperator {
  key: TorrentTagKey;
  op: string;
  value: string;
  raw: string;
  start: number;
  end: number;
}

export interface ParsedSearchQuery {
  text: string;
  terms: string[];
  excluded: string[];
  operators: QueryOperator[];
}

export interface SearchSubmission {
  parsed: ParsedSearchQuery;
  serverQuery: string;
  displayQuery: string;
  filters: Partial<SearchFilters>;
  source: Source | null;
}

export interface ReleaseInfo {
  resolution: string | null;
  source: string | null;
  codecs: string[];
  audio: string[];
  languages: string[];
  hdr: boolean;
  dv: boolean;
  cam: boolean;
  pack: boolean;
  trusted: boolean;
  year: number | null;
  season: number | null;
  episode: number | null;
  group: string | null;
}
