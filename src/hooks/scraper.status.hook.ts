import { useMutation, useQueryClient } from "@tanstack/react-query";

import { torrentApi } from "@/api/torrent.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { showError } from "@/lib/core/ui/notification.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import type { ScraperSourceStatus } from "@/types/api/scraper";

export const STATUS_POLL_MS = 5000;

export function useScraperStatuses(alwaysPoll = false) {
  return useAppQuery("live", {
    queryKey: queryKeys.scraperStatuses(),
    queryFn: () => torrentApi.scraperSourceStatuses(),
    staleTime: 0,
    retry: false,
    refetchInterval: (query) => {
      if (alwaysPoll) return STATUS_POLL_MS;
      const statuses = query.state.data;

      if (!statuses) return false;

      return statuses.some((status) => status.state !== "closed") ? STATUS_POLL_MS : false;
    },
  });
}

export function useResetScraperSource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (source: string) => {
      const [result, error] = await attempt(torrentApi.scraperResetSource(source));

      if (error) {
        showError(tr("common.error"), tr("search.breaker.failed"));

        return null;
      }

      return result;
    },
    onSuccess: (result) => {
      if (!result) return;
      queryClient.setQueryData<ScraperSourceStatus[]>(queryKeys.scraperStatuses(), (old) =>
        old?.map((status) => (status.source === result.source ? result : status)),
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.scraperStatuses() });
    },
  });
}
