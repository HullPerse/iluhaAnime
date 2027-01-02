import { attempt } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { getMangaCachedDetails } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import { QUERY_PRESETS } from "@/config/system/query.config";
import {
  cachedDetailsKey,
  detailRequestKey,
  isDetailAbort,
  isMangaDetailsStale,
  mangaDetailRequests,
} from "@/lib/manga/detail.refresh.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaLibDomain } from "@/types/ui/settings";

export function useMangaDetailData(source: MangaSource, id: string, nsfw: boolean) {
  const client = useQueryClient();
  const requestDomain = useCell(settingsAtoms.mangaLibRequestDomain);
  const domain: MangaLibDomain | null = source === "mangalib" ? requestDomain : null;
  const cachedKey = cachedDetailsKey(source, id);
  const requestKey = detailRequestKey(source, id, nsfw, domain);
  const [autoError, setAutoError] = useState<Error | null>(null);
  const [autoPending, setAutoPending] = useState<boolean>(false);
  const [manual, setManual] = useState<{ pending: boolean; error: Error | null }>({
    pending: false,
    error: null,
  });
  const mounted = useRef<boolean>(true);
  const manualToken = useRef<number>(0);
  const cached = useQuery({
    queryKey: cachedKey,
    queryFn: () => getMangaCachedDetails(source, id),
    ...QUERY_PRESETS.static,
    retry: false,
  });
  const cacheMiss = cached.data === null || cached.data === undefined || cached.isError;
  const needsFresh = cached.isFetched && (cacheMiss || isMangaDetailsStale(cached.dataUpdatedAt));

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    mangaDetailRequests.retain(client, requestKey);

    return () => {
      mangaDetailRequests.release(client, requestKey);
    };
  }, [client, requestKey]);

  useEffect(() => {
    setAutoError(null);
    setAutoPending(false);
    setManual({ pending: false, error: null });
    manualToken.current += 1;
  }, [requestKey]);

  useEffect(() => {
    if (!needsFresh) return;
    let active = true;

    setAutoError(null);
    if (cacheMiss) setAutoPending(true);

    void (async () => {
      const [, error] = await attempt(
        mangaDetailRequests.request({
          client,
          key: requestKey,
          source,
          id,
          nsfw,
          manual: false,
        }),
      );

      if (!active || !mounted.current) return;
      setAutoPending(false);

      if (error === null) {
        setAutoError(null);

        return;
      }

      if (!isDetailAbort(error)) setAutoError(error);
    })();

    return () => {
      active = false;
    };
  }, [cacheMiss, client, id, needsFresh, nsfw, requestKey, source]);

  const runManual = useCallback<() => Promise<void>>(async () => {
    if (!mounted.current) return;
    const token = manualToken.current + 1;

    manualToken.current = token;
    setManual({ pending: true, error: null });
    const [, error] = await attempt(
      mangaDetailRequests.request({
        client,
        key: requestKey,
        source,
        id,
        nsfw,
        manual: true,
      }),
    );

    if (!mounted.current) return;
    if (token !== manualToken.current) return;

    if (error !== null) {
      setManual({ pending: false, error: isDetailAbort(error) ? null : error });

      return;
    }

    setAutoError(null);
    setAutoPending(false);
    setManual({ pending: false, error: null });
  }, [client, id, nsfw, requestKey, source]);
  const mutate = useCallback<() => void>(() => {
    void runManual();
  }, [runManual]);
  const fallback = cached.data;
  const data =
    source === "ranobelib" && !nsfw && fallback?.title.rating === "pornographic"
      ? undefined
      : (fallback ?? undefined);

  return {
    data,
    error: autoError,
    isPending:
      !data &&
      (cached.isPending ||
        autoPending ||
        (cacheMiss && cached.isFetched && autoError === null)),
    refetch: runManual,
    refresh: {
      error: manual.error,
      isPending: manual.pending,
      mutate,
    },
  };
}
