import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import type { TorrLifecycleFilter, TorrentSort } from "@/config/search/torrent.search.config";
import { NO_TORRENTS } from "@/config/system/common.config";
import { useHostStats } from "@/hooks/host.stats.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { useTorrentBulk } from "@/hooks/torrent/bulk.hook";
import { useDhtStats, useTorrentListenPort, useTorrents } from "@/hooks/torrent/queries.hook";
import { focusMainSearch } from "@/lib/ui/focus.hotkeys.utils";
import { torrentRoute } from "@/routes/__root.defs";
import { cacheAtoms } from "@/store/cache.store";
import { consumeMagnetDeepLink, consumeTorrDeepLink, deeplinkAtoms } from "@/store/deeplink.store";
import { torrentAtoms } from "@/store/download.store";
import { useCell } from "@hullperse/hp_utils/react";

export function useTorrentBase() {
  const queryClient = useQueryClient();
  useResolvedHotkeys<"focus-main">(
    [{ id: "focus-main", chord: "ctrl+KeyK", repeat: "once", keybindId: "focus.main" }],
    {
      onAction: () => focusMainSearch(),
    },
  );
  const { data, isLoading: torrentsLoading } = useTorrents();
  const torrents = data ?? NO_TORRENTS;
  const limits = useCell(torrentAtoms.limits);
  const torrentOrder = useCell(cacheAtoms.torrentOrder);
  const opInFlight = useCell(torrentAtoms.opInFlight);
  const { bulkBusy, recreateTargets, setRecreateTargets, recreateTorrents, runBulk } =
    useTorrentBulk();
  const { data: listenPort } = useTorrentListenPort();
  const { data: dhtStats } = useDhtStats();

  const [downloadInput, setDownloadInput] = useState<string>(
    limits.download === null ? "" : String(limits.download),
  );
  const [uploadInput, setUploadInput] = useState<string>(
    limits.upload === null ? "" : String(limits.upload),
  );
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showMagnetModal, setShowMagnetModal] = useState<boolean>(false);
  const [magnetPrefill, setMagnetPrefill] = useState<string | null>(null);
  const torrentTarget = useCell(deeplinkAtoms.torrentTarget);
  const magnetTarget = useCell(deeplinkAtoms.magnetTarget);
  useEffect(() => {
    if (!torrentTarget) return;
    setMagnetPrefill(`magnet:?xt=urn:btih:${torrentTarget.infoHash}`);
    setShowMagnetModal(true);
    consumeTorrDeepLink();
  }, [torrentTarget, setShowMagnetModal, setMagnetPrefill]);
  useEffect(() => {
    if (!magnetTarget) return;
    setMagnetPrefill(magnetTarget);
    setShowMagnetModal(true);
    consumeMagnetDeepLink();
  }, [magnetTarget, setShowMagnetModal, setMagnetPrefill]);
  const torrentSearch = torrentRoute.useSearch();
  const navigate = torrentRoute.useNavigate();
  const filterQuery = torrentSearch.q;
  const sortBy = torrentSearch.sort;
  const sortAsc = torrentSearch.dir === "asc";
  const page = torrentSearch.page;

  const handleFilterQuery = useCallback<(value: string) => void>(
    (value: string) => {
      navigate({ search: (prev) => ({ ...prev, q: value, page: 1 }), replace: true });
    },
    [navigate],
  );

  const setSort = useCallback<(value: TorrentSort) => void>(
    (value: TorrentSort) => {
      navigate({ search: (prev) => ({ ...prev, sort: value, page: 1 }) });
    },
    [navigate],
  );

  const handleToggleSortDir = useCallback<() => void>(() => {
    navigate({ search: (prev) => ({ ...prev, dir: prev.dir === "asc" ? "desc" : "asc" }) });
  }, [navigate]);

  const handlePage = useCallback<(next: number) => void>(
    (next: number) => {
      navigate({ search: (prev) => ({ ...prev, page: next }) });
    },
    [navigate],
  );
  const listRef = useRef<HTMLElement>(null);
  const { t } = useI18n();
  const bulkRecheckErrsTitle = useKeybindTitle(
    t("torrent.bulk.recheck.errors"),
    "torrent.recheck.errors",
  );
  const hostStats = useHostStats(true);
  const lifecycleFilter = torrentSearch.lifecycle;

  const setLifecycleFilter = useCallback<(value: TorrLifecycleFilter) => void>(
    (value: TorrLifecycleFilter) => {
      navigate({ search: (prev) => ({ ...prev, lifecycle: value, page: 1 }) });
    },
    [navigate],
  );

  return {
    queryClient,
    torrentsLoading,
    torrents,
    limits,
    torrentOrder,
    opInFlight,
    bulkBusy,
    recreateTargets,
    setRecreateTargets,
    recreateTorrents,
    runBulk,
    listenPort,
    dhtStats,
    downloadInput,
    setDownloadInput,
    uploadInput,
    setUploadInput,
    expanded,
    setExpanded,
    selected,
    setSelected,
    showCreateModal,
    setShowCreateModal,
    showMagnetModal,
    setShowMagnetModal,
    magnetPrefill,
    setMagnetPrefill,
    navigate,
    filterQuery,
    sortBy,
    sortAsc,
    page,
    handleFilterQuery,
    setSort,
    handleToggleSortDir,
    handlePage,
    listRef,
    t,
    bulkRecheckErrsTitle,
    hostStats,
    lifecycleFilter,
    setLifecycleFilter,
  };
}
