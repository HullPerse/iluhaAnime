import { createContext, useContext } from "react";

import type { CoverSharedData } from "@/types/search/cover";
import type { TorrentCoverMode } from "@/types/ui/settings";

export const CoverSharedContext = createContext<CoverSharedData | null>(null);

export function useCoverShared(): CoverSharedData {
  const shared = useContext<CoverSharedData | null>(CoverSharedContext);

  if (!shared) throw new Error("Search cover provider is missing");

  return shared;
}

export function useCoverMode(): TorrentCoverMode {
  return useCoverShared().coverMode;
}
