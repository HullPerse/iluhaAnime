import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useMemo } from "react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";

import type { useSearchQuery } from "@/hooks/search/query.hook";
import { parseTorrentTags } from "@/lib/torrent/torrent.tags.utils";
import type { SearchFilters, Source } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

export function useSearchDefaultView(query: ReturnType<typeof useSearchQuery>) {
  const {
    didYouMean,
    searchParams,
    submittedQuery,
    setSelectedTorrent,
    resultSource,
    source,
    changeSource,
    setShowLogin,
    setShowApiModal,
    setShowEraiLogin,
    setShowFilters,
    setFilters,
    refetch,
    copyMagnetFor,
    openMagnetFor,
    downloadMagnetFor,
  } = query;
  const highlightRanges = useMemo<{ start: number; end: number }[]>(() => {
    if (didYouMean && searchParams === submittedQuery) {
      return [{ start: 0, end: searchParams.length }];
    }

    return parseTorrentTags(searchParams).tags.map((tag) => ({
      start: tag.start,
      end: tag.end,
    }));
  }, [didYouMean, searchParams, submittedQuery]);

  const handleOpenLink = useCallback<(item: Anime) => Promise<void>>(async (item: Anime) => {
    const [, error] = await attempt(openUrl(item.link));

    if (error) reportBackgroundError("search.open-url", error);
  }, []);

  const handleOpenDetails = useCallback<(item: Anime) => void>(
    (item: Anime) => setSelectedTorrent({ item, source: resultSource ?? source }),
    [resultSource, source, setSelectedTorrent],
  );

  const handleChangeSource = useCallback<(v: Source) => void>(
    (v) => changeSource(v),
    [changeSource],
  );
  const handleSetShowLogin = useCallback<() => void>(() => setShowLogin(true), [setShowLogin]);
  const handleSetShowApiModal = useCallback<() => void>(
    () => setShowApiModal(true),
    [setShowApiModal],
  );
  const handleEraiLoginOpen = useCallback<() => void>(
    () => setShowEraiLogin(true),
    [setShowEraiLogin],
  );
  const handleSetShowFilters = useCallback<() => void>(
    () => setShowFilters(true),
    [setShowFilters],
  );
  const handleSetFilters = useCallback<(f: SearchFilters) => void>(
    (f: SearchFilters) => setFilters(f),
    [setFilters],
  );
  const handleClose = useCallback<() => void>(() => setShowFilters(false), [setShowFilters]);
  const handleRefetch = useCallback<() => void>(() => refetch(), [refetch]);
  const handleCopyMagnetFor = useCallback<(item: Anime) => void>(
    (item) => copyMagnetFor(item),
    [copyMagnetFor],
  );
  const handleOpenMagnetFor = useCallback<(item: Anime) => void>(
    (item) => openMagnetFor(item),
    [openMagnetFor],
  );
  const handleDownload = useCallback<(item: Anime) => Promise<void>>(
    async (item) => {
      setSelectedTorrent(null);
      await downloadMagnetFor(item);
    },
    [setSelectedTorrent, downloadMagnetFor],
  );

  return {
    highlightRanges,
    handleOpenLink,
    handleOpenDetails,
    handleChangeSource,
    handleSetShowLogin,
    handleSetShowApiModal,
    handleEraiLoginOpen,
    handleSetShowFilters,
    handleSetFilters,
    handleClose,
    handleRefetch,
    handleCopyMagnetFor,
    handleOpenMagnetFor,
    handleDownload,
  };
}
