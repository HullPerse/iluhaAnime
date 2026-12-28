import { useCell } from "@hullperse/hp_utils/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { mangaLibraryKey } from "@/api/manga.api";
import { refreshMangaLibrary } from "@/lib/manga/library.refresh.utils";
import { publishRefresh } from "@/lib/manga/manga.notifications.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaRefreshEvent } from "@/types/manga/library";

const INTERVAL = 30 * 60 * 1000;

export function useMangaBgRefresh() {
  const enabled = useCell(settingsAtoms.mangaBackgroundRefresh);
  const tabEnabled = useCell(settingsAtoms.mangaTabEnabled);
  const client = useQueryClient();
  useQuery({
    queryKey: ["manga", "backgroundRefresh"],
    enabled: enabled && tabEnabled,
    staleTime: INTERVAL,
    refetchInterval: INTERVAL,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async ({ signal }) => {
      const pollId = Date.now();
      const events: MangaRefreshEvent[] = [];
      await refreshMangaLibrary({
        background: true,
        signal,
        onNotification: (item, notification) => events.push({ item, notification }),
      });

      if (!signal.aborted) publishRefresh(events, pollId);
      await client.invalidateQueries({ queryKey: mangaLibraryKey });

      return Date.now();
    },
  });
}
