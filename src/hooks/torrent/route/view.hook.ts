import type { Dispatch, SetStateAction } from "react";
import type { DragEndEvent } from "@dnd-kit/core";
import { PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { useCallback, useEffect, useMemo } from "react";

import type { TorrLifecycleFilter, TorrentSort } from "@/config/search/torrent.search.config";
import { TORRENT_PAGE_SIZE } from "@/config/system/common.config";
import { LIFECYCLE_TABS } from "@/config/torrent/sort.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { useTorrentBulkActions } from "@/hooks/torrent/route/bulk.hook";
import type { useTorrentBase } from "@/hooks/torrent/route/base.hook";
import { paginate } from "@/lib/core/text/pagination.utils";
import { ignoreTabCycle, stepTabId } from "@/lib/ui/tabs.hotkeys.utils";
import { pruneSelection } from "@/lib/torrent/bulk.utils";
import { sortTorrents } from "@/lib/torrent/sort.utils";
import { getTorrentLifecycle } from "@/lib/torrent/torrent.common.utils";
import { moveTorrentOrderTo, syncTorrentOrder } from "@/store/cache.store";
import type { TorrentInfo } from "@/types/torrent/torrent";

function useTorrentFilters({
  torrents,
  lifecycleFilter,
  filterQuery,
  sortBy,
  sortAsc,
  torrentOrder,
  page,
  handlePage,
  selected,
  setSelected,
  expanded,
  setExpanded,
}: {
  torrents: TorrentInfo[];
  lifecycleFilter: TorrLifecycleFilter;
  filterQuery: string;
  sortBy: TorrentSort;
  sortAsc: boolean;
  torrentOrder: number[] | readonly number[];
  page: number;
  handlePage: (next: number) => void;
  selected: ReadonlySet<number>;
  setSelected: Dispatch<SetStateAction<ReadonlySet<number>>>;
  expanded: Set<number>;
  setExpanded: Dispatch<SetStateAction<Set<number>>>;
}) {
  const lifecycleTorrents = useMemo<TorrentInfo[]>(() => {
    if (lifecycleFilter === "all") return torrents;

    return torrents.filter((t) => getTorrentLifecycle(t.state, t.finished) === lifecycleFilter);
  }, [torrents, lifecycleFilter]);

  const filteredTorrents = useMemo<TorrentInfo[]>(() => {
    const list = filterQuery.trim()
      ? lifecycleTorrents.filter((t) => t.name.toLowerCase().includes(filterQuery.toLowerCase()))
      : lifecycleTorrents;

    return sortTorrents(list, sortBy, sortAsc, torrentOrder);
  }, [lifecycleTorrents, filterQuery, sortBy, sortAsc, torrentOrder]);

  const { total, from, to, lastPage } = usePagination(
    filteredTorrents.length,
    TORRENT_PAGE_SIZE,
    page,
    handlePage,
  );
  const queueRank = useMemo<Map<number, number>>(
    () => new Map(filteredTorrents.map((t, index) => [t.id, index])),
    [filteredTorrents],
  );
  const pagedTorrents = useMemo<TorrentInfo[]>(
    () => paginate(filteredTorrents, page, TORRENT_PAGE_SIZE),
    [filteredTorrents, page],
  );
  const problemTorrents = useMemo<TorrentInfo[]>(
    () => filteredTorrents.filter((torrent) => torrent.error || torrent.missing_files),
    [filteredTorrents],
  );
  const selectedTorrents = useMemo<TorrentInfo[]>(
    () => filteredTorrents.filter((torrent) => selected.has(torrent.id)),
    [filteredTorrents, selected],
  );
  useEffect(() => {
    setSelected((prev) => pruneSelection(prev, filteredTorrents));
    setExpanded((prev) => {
      const pruned = pruneSelection(prev, filteredTorrents);

      return pruned === prev ? prev : new Set(pruned);
    });
  }, [filteredTorrents, setExpanded, setSelected]);
  const visibleIds = useMemo<number[]>(() => pagedTorrents.map((t) => t.id), [pagedTorrents]);
  const expandedIds = useMemo<Set<number>>(
    () => new Set(visibleIds.filter((id) => expanded.has(id))),
    [visibleIds, expanded],
  );

  return {
    filteredTorrents,
    total,
    from,
    to,
    lastPage,
    queueRank,
    pagedTorrents,
    problemTorrents,
    selectedTorrents,
    visibleIds,
    expandedIds,
  };
}

export function useTorrentView({ base }: { base: ReturnType<typeof useTorrentBase> }) {
  const {
    torrents,
    lifecycleFilter,
    filterQuery,
    sortBy,
    sortAsc,
    torrentOrder,
    page,
    handlePage,
    runBulk,
    bulkBusy,
    selected,
    setSelected,
    expanded,
    setExpanded,
    setLifecycleFilter,
  } = base;
  useResolvedHotkeys<"tab-prev" | "tab-next">(
    [
      { id: "tab-prev", chord: "Shift+BracketLeft", repeat: "once", keybindId: "tab.prev" },
      { id: "tab-next", chord: "Shift+BracketRight", repeat: "once", keybindId: "tab.next" },
    ],
    {
      ignore: (event) => ignoreTabCycle(event),
      onAction: (id) => {
        const next = stepTabId(LIFECYCLE_TABS, lifecycleFilter, id === "tab-next" ? 1 : -1);

        if (next) setLifecycleFilter(next);
      },
    },
  );
  const queueSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  useEffect(() => {
    syncTorrentOrder(torrents.map((t) => t.id));
  }, [torrents]);

  const filters = useTorrentFilters({
    torrents,
    lifecycleFilter,
    filterQuery,
    sortBy,
    sortAsc,
    torrentOrder,
    page,
    handlePage,
    selected,
    setSelected,
    expanded,
    setExpanded,
  });
  const bulk = useTorrentBulkActions({
    selectedTorrents: filters.selectedTorrents,
    runBulk,
    bulkBusy,
    problemTorrents: filters.problemTorrents,
    filteredTorrents: filters.filteredTorrents,
  });
  const handleQueueDragEnd = useCallback<(event: DragEndEvent) => void>((event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) return;
    moveTorrentOrderTo(Number(active.id), Number(over.id));
  }, []);

  return { ...filters, ...bulk, queueSensors, handleQueueDragEnd };
}
