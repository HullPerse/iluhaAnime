import type { Dispatch, RefObject, SetStateAction } from "react";

import type { Source } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

export interface MagnetDownloadOptions {
  magnetsRef: RefObject<Record<string, string>>;
  setMagnets: Dispatch<SetStateAction<Record<string, string>>>;
  setLoadingMagnet: Dispatch<SetStateAction<Record<string, boolean>>>;
  resultSourceRef: RefObject<Source | null>;
  sourceRef: RefObject<Source>;
}

export interface SubmitQueryOptions {
  searchParams: string;
  setSearchParams: Dispatch<SetStateAction<string>>;
  submittedQuery: string;
  setSubmittedQuery: Dispatch<SetStateAction<string>>;
  setRawQuery: Dispatch<SetStateAction<string>>;
  setSearchRequest: Dispatch<SetStateAction<number>>;
  setSource: Dispatch<SetStateAction<Source>>;
  setNyaaPage: Dispatch<SetStateAction<number>>;
  setMaxPage: Dispatch<SetStateAction<number>>;
  isLoading: boolean;
  data: Anime[] | undefined;
  searchSymSpellEnabled: boolean;
}
