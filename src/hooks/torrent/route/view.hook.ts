import type { Dispatch, SetStateAction } from "react";
import type { DragEndEvent } from "@dnd-kit/core";
import { PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { useCallback, useEffect, useMemo, useRef } from "react";

import type { TorrLifecycleFilter, TorrentSort } from "@/config/search/torrent.search.config";
import { TORRENT_PAGE_SIZE } from "@/config/system/common.config";
import { LIFECYCLE_TABS } from "@/config/torrent/sort.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { useTorrentBulkActions } from "@/hooks/torrent/route/bulk.hook";
import type { useTorrentBase } from "@/hooks/torrent/route/base.hook";
import { paginate } from "@/lib/core/text/pagination.utils";
import { ignoreTabCycle, stepTabId } from "@/lib/ui/tabs.hotkeys.utils";
import { pruneSelectionIds } from "@/lib/torrent/bulk.utils";
import { isCurrentDownload } from "@/lib/torrent/torrent.common.utils";
import { buildTorrentOrder, cachedTorrentOrder, torrentOrderKey } from "@/lib/torrent/view.utils";
import { moveTorrentOrderTo, syncTorrentOrder } from "@/store/cache.store";
import type { TorrentInfo } from "@/types/torrent/torrent";
import type { TorrentOrderCache } from "@/types/torrent/view";

const NO_TORRENTS: TorrentInfo[] = [];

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
  const order = useMemo<TorrentOrderCache>(() => {
    const key = torrentOrderKey({
      torrents,
      lifecycleFilter,
      filterQuery,
      sortBy,
      sortAsc,
      torrentOrder,
    });

    return cachedTorrentOrder(key, () =>
      buildTorrentOrder({
        torrents,
        lifecycleFilter,
        filterQuery,
        sortBy,
        sortAsc,
        torrentOrder,
        key,
      }),
    );
  }, [filterQuery, lifecycleFilter, sortAsc, sortBy, torrentOrder, torrents]);
  const indexById = useMemo<Map<number, TorrentInfo>>(
    () => new Map(torrents.map((torrent) => [torrent.id, torrent])),
    [torrents],
  );
  const filteredTorrents = order.items;
  const { total, from, to, lastPage } = usePagination(
    order.ids.length,
    TORRENT_PAGE_SIZE,
    page,
    handlePage,
  );
  const pageIds = useMemo<number[]>(
    () => paginate(order.ids, page, TORRENT_PAGE_SIZE),
    [order.ids, page],
  );
  const pagedTorrents = useMemo<TorrentInfo[]>(() => {
    if (pageIds.length === 0) return NO_TORRENTS;
    const items: TorrentInfo[] = [];

    for (const id of pageIds) {
      const torrent = indexById.get(id);

      if (torrent !== undefined) items.push(torrent);
    }

    return items;
  }, [indexById, pageIds]);
  const problemTorrents = useMemo<TorrentInfo[]>(() => {
    if (order.problemIds.length === 0) return NO_TORRENTS;
    const items: TorrentInfo[] = [];

    for (const id of order.problemIds) {
      const torrent = indexById.get(id);

      if (torrent !== undefined) items.push(torrent);
    }

    return items;
  }, [indexById, order.problemIds]);
  const selectedTorrents = useMemo<TorrentInfo[]>(() => {
    if (selected.size === 0) return NO_TORRENTS;
    const ids: number[] = [];

    for (const id of selected) {
      if (order.queueRank.has(id)) ids.push(id);
    }

    if (ids.length === 0) return NO_TORRENTS;
    ids.sort((a, b) => (order.queueRank.get(a) ?? 0) - (order.queueRank.get(b) ?? 0));
    const items: TorrentInfo[] = [];

    for (const id of ids) {
      const torrent = indexById.get(id);

      if (torrent !== undefined) items.push(torrent);
    }

    return items;
  }, [indexById, order.queueRank, selected]);
  useEffect(() => {
    const allowed = new Set(order.ids);

    setSelected((prev) => pruneSelectionIds(prev, allowed));
    setExpanded((prev) => {
      const pruned = pruneSelectionIds(prev, allowed);

      return pruned === prev ? prev : new Set(pruned);
    });
  }, [order.ids, setExpanded, setSelected]);
  const visibleIds = pageIds;
  const expandedIds = useMemo<Set<number>>(
    () => new Set(visibleIds.filter((id) => expanded.has(id))),
    [visibleIds, expanded],
  );
  const pollExpandedIds = useMemo<Set<number>>(() => {
    const ids = new Set<number>();

    for (const id of expandedIds) {
      const torrent = indexById.get(id);

      if (torrent !== undefined && isCurrentDownload(torrent)) ids.add(id);
    }

    return ids;
  }, [expandedIds, indexById]);

  return {
    filteredTorrents,
    total,
    from,
    to,
    lastPage,
    queueRank: order.queueRank,
    pagedTorrents,
    problemTorrents,
    selectedTorrents,
    visibleIds,
    expandedIds,
    pollExpandedIds,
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
  const syncedIds = useRef<number[]>([]);

  useEffect(() => {
    const previous = syncedIds.current;
    let unchanged = previous.length === torrents.length;

    for (let index = 0; unchanged && index < torrents.length; index++) {
      if (previous[index] !== torrents[index]?.id) unchanged = false;
    }

    if (unchanged) return;
    const ids = torrents.map((torrent) => torrent.id);

    syncedIds.current = ids;
    syncTorrentOrder(ids);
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
