import { withFallback } from "@hullperse/hp_utils/attempt";

import { searchIndexedFiles } from "@/api/file.index.api";
import { PLAYER_FILE_SEARCH_LIMIT } from "@/config/player/playlist.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import type { VideoFileEntry } from "@/types/core/fs";

const EMPTY_RESULTS: VideoFileEntry[] = [];

export function usePlayerFileSearch(query: string, extensions: string[]): VideoFileEntry[] {
  const { data } = useAppQuery("live", {
    queryKey: queryKeys.playerFileSearch(query, extensions),
    queryFn: () =>
      withFallback(searchIndexedFiles(query, extensions, PLAYER_FILE_SEARCH_LIMIT), EMPTY_RESULTS),
    enabled: query.length > 0,
    staleTime: 0,
  });

  return data ?? EMPTY_RESULTS;
}
