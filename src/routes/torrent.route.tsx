import type { CreatedTorrent } from "@/types/torrent/torrent";
import { useTorrentFilesMap } from "@/hooks/torrent/file.queries.hook";
import { DndContext, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { useQueryClient } from "@tanstack/react-query";
import { PackageOpen, Plus, SortAsc, SortDesc } from "lucide-react";
import { useState, useEffect, useMemo, useRef, useCallback } from "react";

import { AnimatedNumber } from "@/components/shared/animated.number.component";
import { ConfirmDialog } from "@/components/shared/confirm.component";
import { HostStatsBars } from "@/components/shared/host.stats/bars.host.stats";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Skeleton } from "@/components/shared/state/skeleton.state";
import Pagination from "@/components/shared/pagination.component";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { NO_TORRENT_FILES, NO_TORRENTS, TORRENT_PAGE_SIZE } from "@/config/system/common.config";
import type { TorrLifecycleFilter, TorrentSort } from "@/config/search/torrent.search.config";
import { LIFECYCLE_TABS } from "@/config/torrent/sort.config";
import { useHostStats } from "@/hooks/host.stats.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { useFolderChanged } from "@/hooks/watcher/changes.watcher.hook";
import { useTorrentBulk, useTorrentBulkDialogs } from "@/hooks/torrent/bulk.hook";
import {
  TORRENTS_QUERY_KEY,
  useTorrentListenPort,
  useDhtStats,
  useTorrents,
} from "@/hooks/torrent/queries.hook";
import { focusMainSearch } from "@/lib/ui/focus.hotkeys.utils";
import { isTextEntryTarget } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import { ignoreTabCycle, stepTabId } from "@/lib/ui/tabs.hotkeys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { isSameOrInside } from "@/lib/core/watchers/paths.watcher.utils";
import { pruneSelection } from "@/lib/torrent/bulk.utils";
import {
  countLiveTorrents,
  formatSpeed,
  getLifecycleLabel,
  getTorrentLifecycle,
} from "@/lib/torrent/torrent.common.utils";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { paginate } from "@/lib/core/text/pagination.utils";
import { sortTorrents } from "@/lib/torrent/sort.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { torrentRoute } from "@/routes/__root.defs";
import {
  cacheAtoms,
  moveTorrentOrder,
  moveTorrentOrderTo,
  setSeedPreference,
  syncTorrentOrder,
} from "@/store/cache.store";
import { consumeMagnetDeepLink, consumeTorrDeepLink, deeplinkAtoms } from "@/store/deeplink.store";
import {
  prepTorrDownload,
  queueTorrentFiles,
  setTorrentSpeedLimits as setSpeedLimits,
  torrentAtoms,
} from "@/store/download.store";
import { getSettingsSnapshot } from "@/store/settings.store";
import type { TorrentInfo } from "@/types/torrent/torrent";

import { BulkLimitsModal } from "@/routes/components/torrent/bulk/limits.bulk";
import { BulkTrackerModal } from "@/routes/components/torrent/bulk/trackers.bulk";
import CreateTorrentModal from "@/routes/components/torrent/create.torrent";
import TorrentNameFilter from "@/routes/components/torrent/filter.torrent";
import { SpeedGraph } from "@/routes/components/torrent/graph.torrent";
import AddTorrentModal from "@/routes/components/torrent/magnet.torrent";
import { TorrentRow } from "@/routes/components/torrent/row.torrent";
import { DeleteTorrentDialog } from "@/routes/components/torrent/sections/delete.sections";
import { TorrentSelectionBar } from "@/routes/components/torrent/sections/selection.sections";
import SpeedLimitForm from "@/routes/components/torrent/speed.torrent";

const handleAddMagnet: (magnet: string) => Promise<void> = (magnet) => prepTorrDownload(magnet);
const handleAddFiles: (paths: string[]) => void = (paths) => queueTorrentFiles(paths);

function TorrentRoute() {
  const {
    queryClient,
    torrentsLoading,
    torrents,
    limits,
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
    queueSensors,
    filteredTorrents,
    total,
    from,
    to,
    lastPage,
    queueRank,
    pagedTorrents,
    problemTorrents,
    selectedTorrents,
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
    handleMoveQueueItem,
    handleQueueDragEnd,
    torrentFilesMap,
    torrentFilesErrors,
    torrentNames,
    summary,
  } = useLogicPart4();

  const handleSpeedLimits = useCallback<() => void>(() => {
    const download = downloadInput === "" ? null : Number(downloadInput);
    const upload = uploadInput === "" ? null : Number(uploadInput);

    if (download !== null && (isNaN(download) || download <= 0)) return;

    if (upload !== null && (isNaN(upload) || upload <= 0)) return;
    setSpeedLimits({ download, upload });
  }, [downloadInput, uploadInput]);

  const handleToggleSelected = useCallback<(id: number, value: boolean) => void>(
    (id: number, value: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev);

        if (value) next.add(id);
        else next.delete(id);

        return next;
      });
    },
    [setSelected],
  );

  const handleToggleExpanded = useCallback<(id: number) => void>(
    (id: number) => {
      setExpanded((prev) => {
        const next = new Set(prev);

        if (next.has(id)) next.delete(id);
        else next.add(id);

        return next;
      });
    },
    [setExpanded],
  );

  const handleSetSort = useCallback<(v: "custom" | "progress" | "name" | "size" | "speed") => void>(
    (v) => setSort(v as TorrentSort),
    [setSort],
  );
  const handleClick = useCallback<() => void>(() => setShowMagnetModal(true), [setShowMagnetModal]);
  const handleButtonClick = useCallback<() => void>(
    () => setShowCreateModal(true),
    [setShowCreateModal],
  );
  const handleRunBulk = useCallback<() => Promise<void>>(
    () => runBulk("recheck", problemTorrents),
    [runBulk, problemTorrents],
  );
  const handlePause = useCallback<() => Promise<void>>(
    () => runBulk("pause", selectedTorrents),
    [runBulk, selectedTorrents],
  );
  const handleResume = useCallback<() => Promise<void>>(
    () => runBulk("resume", selectedTorrents),
    [runBulk, selectedTorrents],
  );
  const handleRecheck = useCallback<() => Promise<void>>(
    () => runBulk("recheck", selectedTorrents),
    [runBulk, selectedTorrents],
  );
  const handleRequestRemove = useCallback<() => void>(
    () => requestRemove(selectedTorrents),
    [requestRemove, selectedTorrents],
  );
  const handleSetSelected = useCallback<() => void>(
    () => setSelected(new Set(filteredTorrents.map((torrent) => torrent.id))),
    [setSelected, filteredTorrents],
  );
  const handleClear = useCallback<() => void>(() => setSelected(new Set()), [setSelected]);
  const handleConfirmRemove = useCallback<() => void>(() => confirmRemove(true), [confirmRemove]);
  const handleKeepFiles = useCallback<() => void>(() => confirmRemove(false), [confirmRemove]);
  const handleConfirm = useCallback<() => void>(() => {
    const targets = recreateTargets;
    setRecreateTargets([]);
    recreateTorrents(targets).catch((error) => reportBackgroundError("torrent.recreate", error));
  }, [recreateTargets, setRecreateTargets, recreateTorrents]);
  const handleCancel = useCallback<() => void>(() => setRecreateTargets([]), [setRecreateTargets]);
  const handleClose = useCallback<() => void>(() => setRecreateTargets([]), [setRecreateTargets]);
  const handleCreated = useCallback<(created: CreatedTorrent) => void>(
    (created) => {
      setSeedPreference(created.id, true);
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });
    },
    [queryClient],
  );

  return (
    <div
      data-scroll-root
      className="scroll-edge-fade flex h-full w-full scrollbar-gutter-stable flex-col gap-1 overflow-y-auto"
    >
      <renderParts.part1
        limits={limits}
        downloadInput={downloadInput}
        uploadInput={uploadInput}
        setDownloadInput={setDownloadInput}
        setUploadInput={setUploadInput}
        handleSpeedLimits={handleSpeedLimits}
        t={t}
        torrents={torrents}
        summary={summary}
        listenPort={listenPort}
        hostStats={hostStats}
        dhtStats={dhtStats}
        lifecycleFilter={lifecycleFilter}
        setLifecycleFilter={setLifecycleFilter}
      />
      <renderParts.part2
        torrentNames={torrentNames}
        filterQuery={filterQuery}
        handleFilterQuery={handleFilterQuery}
        sortBy={sortBy}
        handleSetSort={handleSetSort}
        t={t}
        handleToggleSortDir={handleToggleSortDir}
        sortAsc={sortAsc}
        handleClick={handleClick}
        handleButtonClick={handleButtonClick}
        bulkBusy={bulkBusy}
        problemTorrents={problemTorrents}
        handleRunBulk={handleRunBulk}
        bulkRecheckErrsTitle={bulkRecheckErrsTitle}
        torrentsLoading={torrentsLoading}
        total={total}
        queueSensors={queueSensors}
        handleQueueDragEnd={handleQueueDragEnd}
        listRef={listRef}
        pagedTorrents={pagedTorrents}
        torrentFilesMap={torrentFilesMap}
        torrentFilesErrors={torrentFilesErrors}
        expanded={expanded}
        selected={selected}
        opInFlight={opInFlight}
        queueRank={queueRank}
        filteredTorrents={filteredTorrents}
        handleMoveQueueItem={handleMoveQueueItem}
        handleToggleExpanded={handleToggleExpanded}
        handleToggleSelected={handleToggleSelected}
        handlePause={handlePause}
        handleResume={handleResume}
        handleRecheck={handleRecheck}
        handleRequestRemove={handleRequestRemove}
        openTrackers={openTrackers}
        openLimits={openLimits}
        handleSetSelected={handleSetSelected}
        handleClear={handleClear}
      />
      <renderParts.part3
        total={total}
        page={page}
        lastPage={lastPage}
        from={from}
        to={to}
        handlePage={handlePage}
        t={t}
        removeTargets={removeTargets}
        handleConfirmRemove={handleConfirmRemove}
        handleKeepFiles={handleKeepFiles}
        closeRemove={closeRemove}
        trackersOpen={trackersOpen}
        bulkBusy={bulkBusy}
        closeTrackers={closeTrackers}
        applyTrackers={applyTrackers}
        limitsOpen={limitsOpen}
        closeLimits={closeLimits}
        applyLimits={applyLimits}
        recreateTargets={recreateTargets}
        handleConfirm={handleConfirm}
        handleCancel={handleCancel}
        handleClose={handleClose}
        showCreateModal={showCreateModal}
        setShowCreateModal={setShowCreateModal}
        handleCreated={handleCreated}
        showMagnetModal={showMagnetModal}
        magnetPrefill={magnetPrefill}
        setShowMagnetModal={setShowMagnetModal}
        setMagnetPrefill={setMagnetPrefill}
      />
    </div>
  );
}

export default TorrentRoute;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };

function renderPart1({
  limits,
  downloadInput,
  uploadInput,
  setDownloadInput,
  setUploadInput,
  handleSpeedLimits,
  t,
  torrents,
  summary,
  listenPort,
  hostStats,
  dhtStats,
  lifecycleFilter,
  setLifecycleFilter,
}: {
  limits: import("@/types/torrent/torrent").SpeedLimits;
  downloadInput: string;
  uploadInput: string;
  setDownloadInput: React.Dispatch<React.SetStateAction<string>>;
  setUploadInput: React.Dispatch<React.SetStateAction<string>>;
  handleSpeedLimits: () => void;
  t: ReturnType<typeof useI18n>["t"];
  torrents: import("@/types/torrent/torrent").TorrentInfo[];
  summary: { active: number; seeding: number; peers: number; download: number; upload: number };
  listenPort: number | null | undefined;
  hostStats: import("@/types/core/ipc").HostStats | null;
  dhtStats: import("@/types/torrent/torrent").DhtStatus | null | undefined;
  lifecycleFilter: "all" | "completed" | "live" | "paused" | "seeding" | "staging";
  setLifecycleFilter: (value: import("@/types/search/torrent.search").TorrLifecycleFilter) => void;
}) {
  return (
    <>
      <SpeedLimitForm
        limits={limits}
        downloadInput={downloadInput}
        uploadInput={uploadInput}
        onDownloadChange={setDownloadInput}
        onUploadChange={setUploadInput}
        onApply={handleSpeedLimits}
      />
      <section
        className="windows95-active-border bg-primary flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1"
        role="status"
        aria-live="polite"
      >
        <span className="windows95-text text-xs">
          {t("torrent.summary.total", { count: torrents.length })}
        </span>
        <span className="windows95-text text-highlight text-xs">
          {t("torrent.summary.active", { count: summary.active })}
        </span>
        <span className="windows95-text text-success text-xs">
          {t("torrent.summary.seeding", { count: summary.seeding })}
        </span>
        <span className="windows95-text ml-auto text-xs">
          {t("torrent.summary.download.label")}{" "}
          <AnimatedNumber value={summary.download} format={formatSpeed} />
        </span>
        <span className="windows95-text text-xs">
          {t("torrent.summary.upload.label")}{" "}
          <AnimatedNumber value={summary.upload} format={formatSpeed} />
        </span>
        {typeof listenPort === "number" && listenPort > 0 && (
          <span className="windows95-text text-hint text-xs">
            {t("torrent.listen.port", { port: listenPort })}
          </span>
        )}
        <HostStatsBars stats={hostStats} />
      </section>
      <SpeedGraph
        download={summary.download}
        upload={summary.upload}
        peers={summary.peers}
        dht={dhtStats}
        active={torrents.length > 0}
      />
      <section className="windows95-active-border bg-primary flex flex-wrap items-center gap-1 p-0.5">
        {LIFECYCLE_TABS.map((lc) => (
          <Button
            key={lc}
            variant={lifecycleFilter === lc ? "outline" : "default"}
            size="default"
            className="px-1 py-0.5 text-xs"
            aria-pressed={lifecycleFilter === lc}
            onClick={() => setLifecycleFilter(lc)}
          >
            {lc === "all" ? t("torrent.all") : getLifecycleLabel(lc, t)}
          </Button>
        ))}
      </section>
    </>
  );
}

function renderPart2({
  torrentNames,
  filterQuery,
  handleFilterQuery,
  sortBy,
  handleSetSort,
  t,
  handleToggleSortDir,
  sortAsc,
  handleClick,
  handleButtonClick,
  bulkBusy,
  problemTorrents,
  handleRunBulk,
  bulkRecheckErrsTitle,
  torrentsLoading,
  total,
  queueSensors,
  handleQueueDragEnd,
  listRef,
  pagedTorrents,
  torrentFilesMap,
  torrentFilesErrors,
  expanded,
  selected,
  opInFlight,
  queueRank,
  filteredTorrents,
  handleMoveQueueItem,
  handleToggleExpanded,
  handleToggleSelected,
  handlePause,
  handleResume,
  handleRecheck,
  handleRequestRemove,
  openTrackers,
  openLimits,
  handleSetSelected,
  handleClear,
}: {
  torrentNames: string[];
  filterQuery: string;
  handleFilterQuery: (value: string) => void;
  sortBy: "custom" | "name" | "progress" | "size" | "speed";
  handleSetSort: (v: "custom" | "name" | "progress" | "size" | "speed") => void;
  t: ReturnType<typeof useI18n>["t"];
  handleToggleSortDir: () => void;
  sortAsc: boolean;
  handleClick: () => void;
  handleButtonClick: () => void;
  bulkBusy: boolean;
  problemTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  handleRunBulk: () => Promise<void>;
  bulkRecheckErrsTitle: string;
  torrentsLoading: boolean;
  total: number;
  queueSensors: import("../../node_modules/@dnd-kit/core/dist/sensors/types").SensorDescriptor<
    import("../../node_modules/@dnd-kit/core/dist/sensors/types").SensorOptions
  >[];
  handleQueueDragEnd: (
    event: import("../../node_modules/@dnd-kit/core/dist/types/events").DragEndEvent,
  ) => void;
  listRef: React.RefObject<HTMLElement | null>;
  pagedTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  torrentFilesMap: Record<number, import("@/types/torrent/torrent").TorrentFileInfo[] | undefined>;
  torrentFilesErrors: Record<number, string>;
  expanded: Set<number>;
  selected: ReadonlySet<number>;
  opInFlight: Record<number, "pause" | "remove" | "resume">;
  queueRank: Map<number, number>;
  filteredTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  handleMoveQueueItem: (id: number, delta: -1 | 1) => void;
  handleToggleExpanded: (id: number) => void;
  handleToggleSelected: (id: number, value: boolean) => void;
  handlePause: () => Promise<void>;
  handleResume: () => Promise<void>;
  handleRecheck: () => Promise<void>;
  handleRequestRemove: () => void;
  openTrackers: () => void;
  openLimits: () => void;
  handleSetSelected: () => void;
  handleClear: () => void;
}) {
  return (
    <>
      <section className="windows95-active-border bg-primary flex flex-wrap items-center gap-2 p-1">
        <TorrentNameFilter
          className="ml-2"
          names={torrentNames}
          query={filterQuery}
          onQueryChange={handleFilterQuery}
        />
        <Select
          className="h-6 w-24"
          value={sortBy}
          onChange={handleSetSort}
          options={[
            { value: "name", label: t("torrent.sort.name") },
            { value: "size", label: t("torrent.sort.size") },
            { value: "progress", label: t("torrent.sort.progress") },
            { value: "speed", label: t("torrent.sort.speed") },
            { value: "custom", label: t("torrent.sort.custom") },
          ]}
        />
        <Button
          size="icon"
          className="size-5"
          onClick={handleToggleSortDir}
          disabled={sortBy === "custom"}
          hint={sortAsc ? t("torrent.sort.asc") : t("torrent.sort.desc")}
        >
          {sortAsc ? <SortAsc className="size-3" /> : <SortDesc className="size-3" />}
        </Button>
        <Button className="windows95-text flex items-center" onClick={handleClick}>
          <Plus className="size-4" />
          {t("torrent.add.magnet")}
        </Button>
        <Button className="windows95-text flex items-center" onClick={handleButtonClick}>
          {t("torrent.create.confirm")}
        </Button>
        <Button
          className="windows95-text flex items-center"
          disabled={bulkBusy || problemTorrents.length === 0}
          onClick={handleRunBulk}
          hint={bulkRecheckErrsTitle}
        >
          {t("torrent.bulk.recheck.errors")}
        </Button>
      </section>

      {torrentsLoading && total === 0 && (
        <section
          aria-busy
          className="windows95-border bg-primary flex min-h-0 w-full flex-1 items-center justify-center p-1"
        >
          <Skeleton rows={8} className="w-full" rowClassName="h-8" />
        </section>
      )}
      {!torrentsLoading && total === 0 && (
        <EmptyState
          icon={PackageOpen}
          title={t(filterQuery.trim() ? "common.no.results" : "torrent.empty.title")}
          hint={filterQuery.trim() ? undefined : t("torrent.empty.hint")}
          framed={false}
        />
      )}
      {total > 0 && (
        <DndContext sensors={queueSensors} onDragEnd={handleQueueDragEnd}>
          <section
            ref={listRef}
            className="windows95-border bg-primary scroll-edge-fade flex min-h-0 w-full flex-1 scrollbar-gutter-stable flex-col gap-1 overflow-y-auto p-1"
          >
            {pagedTorrents.map((item) => (
              <TorrentRow
                key={item.id}
                item={item}
                files={torrentFilesMap[item.id] ?? NO_TORRENT_FILES}
                filesError={torrentFilesErrors[item.id]}
                isExpanded={expanded.has(item.id)}
                selected={selected.has(item.id)}
                busy={opInFlight[item.id] !== undefined}
                queueIndex={queueRank.get(item.id) ?? 0}
                queueTotal={filteredTorrents.length}
                queueEnabled={sortBy === "custom"}
                onMoveQueue={handleMoveQueueItem}
                onToggleExpand={handleToggleExpanded}
                onSelectChange={handleToggleSelected}
              />
            ))}
          </section>
        </DndContext>
      )}
      {selected.size > 0 && (
        <TorrentSelectionBar
          count={selected.size}
          busy={bulkBusy}
          onPause={handlePause}
          onResume={handleResume}
          onRecheck={handleRecheck}
          onDelete={handleRequestRemove}
          onTrackers={openTrackers}
          onLimits={openLimits}
          onSelectAll={handleSetSelected}
          onClear={handleClear}
        />
      )}
    </>
  );
}

function renderPart3({
  total,
  page,
  lastPage,
  from,
  to,
  handlePage,
  t,
  removeTargets,
  handleConfirmRemove,
  handleKeepFiles,
  closeRemove,
  trackersOpen,
  bulkBusy,
  closeTrackers,
  applyTrackers,
  limitsOpen,
  closeLimits,
  applyLimits,
  recreateTargets,
  handleConfirm,
  handleCancel,
  handleClose,
  showCreateModal,
  setShowCreateModal,
  handleCreated,
  showMagnetModal,
  magnetPrefill,
  setShowMagnetModal,
  setMagnetPrefill,
}: {
  total: number;
  page: number;
  lastPage: number;
  from: number;
  to: number;
  handlePage: (next: number) => void;
  t: ReturnType<typeof useI18n>["t"];
  removeTargets: import("@/types/torrent/torrent").TorrentInfo[] | null;
  handleConfirmRemove: () => void;
  handleKeepFiles: () => void;
  closeRemove: () => void;
  trackersOpen: boolean;
  bulkBusy: boolean;
  closeTrackers: () => void;
  applyTrackers: (tracker: string) => void;
  limitsOpen: boolean;
  closeLimits: () => void;
  applyLimits: (limits: import("@/types/torrent/torrent").SpeedLimits) => void;
  recreateTargets: import("@/types/torrent/torrent").TorrentInfo[];
  handleConfirm: () => void;
  handleCancel: () => void;
  handleClose: () => void;
  showCreateModal: boolean;
  setShowCreateModal: React.Dispatch<React.SetStateAction<boolean>>;
  handleCreated: (created: import("@/types/torrent/torrent").CreatedTorrent) => void;
  showMagnetModal: boolean;
  magnetPrefill: string | null;
  setShowMagnetModal: React.Dispatch<React.SetStateAction<boolean>>;
  setMagnetPrefill: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  return (
    <>
      {total > 0 && (
        <Pagination
          total={total}
          page={page}
          lastPage={lastPage}
          from={from}
          to={to}
          onPageChange={handlePage}
          statusText={t("torrent.summary.total", { count: total })}
        />
      )}
      {removeTargets && removeTargets.length > 0 && (
        <DeleteTorrentDialog
          open
          message={t("torrent.delete.message.many")}
          onWithFiles={handleConfirmRemove}
          onKeepFiles={handleKeepFiles}
          onClose={closeRemove}
        />
      )}
      <BulkTrackerModal
        open={trackersOpen}
        busy={bulkBusy}
        onClose={closeTrackers}
        onApply={applyTrackers}
      />
      <BulkLimitsModal
        open={limitsOpen}
        busy={bulkBusy}
        onClose={closeLimits}
        onApply={applyLimits}
      />
      {recreateTargets.length > 0 && (
        <ConfirmDialog
          open
          title={t("torrent.recreate.title")}
          message={t("torrent.bulk.recreate.message", { count: recreateTargets.length })}
          confirmLabel={t("torrent.recreate.confirm")}
          variant="destructive"
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          onClose={handleClose}
        />
      )}
      {showCreateModal && (
        <CreateTorrentModal
          open={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onCreated={handleCreated}
        />
      )}
      {showMagnetModal && (
        <AddTorrentModal
          open={showMagnetModal}
          initialMagnet={magnetPrefill}
          onClose={() => {
            setShowMagnetModal(false);
            setMagnetPrefill(null);
          }}
          onAddMagnet={handleAddMagnet}
          onAddFiles={handleAddFiles}
        />
      )}
    </>
  );
}

function useLogicPart1() {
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

function useLogicPart2({
  selectedTorrents,
  runBulk,
  bulkBusy,
  problemTorrents,
  filteredTorrents,
}: {
  selectedTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  runBulk: (
    kind: import("@/types/torrent/bulk").TorrentBulkKind,
    targets: import("@/types/torrent/torrent").TorrentInfo[],
    deleteFiles?: boolean,
    payload?: import("@/types/torrent/bulk").TorrentBulkPayload,
  ) => Promise<void>;
  bulkBusy: boolean;
  problemTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  filteredTorrents: import("@/types/torrent/torrent").TorrentInfo[];
}) {
  const {
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
  } = useTorrentBulkDialogs(selectedTorrents, runBulk);
  useResolvedHotkeys<"torrent-pause-resume" | "torrent-recheck-errors">(
    [
      {
        id: "torrent-pause-resume",
        chord: "KeyP",
        repeat: "once",
        keybindId: "torrent.pause.resume",
      },
      {
        id: "torrent-recheck-errors",
        chord: "KeyC",
        repeat: "once",
        keybindId: "torrent.recheck.errors",
      },
    ],
    {
      ignore: (event) => isTextEntryTarget(event.target),
      onAction: (id) => {
        if (bulkBusy) return;

        if (id === "torrent-recheck-errors") {
          if (problemTorrents.length > 0) ignore(runBulk("recheck", problemTorrents));

          return;
        }

        if (selectedTorrents.length === 0) return;
        const paused = selectedTorrents.filter((torrent) => torrent.state === "paused");

        if (paused.length > 0) ignore(runBulk("resume", paused));
        else ignore(runBulk("pause", selectedTorrents));
      },
    },
  );
  const filteredTorrentsRef = useRef<TorrentInfo[]>(filteredTorrents);
  useEffect(() => {
    filteredTorrentsRef.current = filteredTorrents;
  }, [filteredTorrents]);
  const handleMoveQueueItem = useCallback<(id: number, delta: -1 | 1) => void>(
    (id: number, delta: -1 | 1) => {
      const list = filteredTorrentsRef.current;
      const index = list.findIndex((t) => t.id === id);
      const neighbor = index === -1 ? undefined : list[index + delta];

      if (!neighbor) return;
      moveTorrentOrder(id, neighbor.id);
    },
    [],
  );

  return {
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
    handleMoveQueueItem,
  };
}

function useLogicPart3() {
  const {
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
  } = useLogicPart1();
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
  const {
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
    handleMoveQueueItem,
  } = useLogicPart2({ selectedTorrents, runBulk, bulkBusy, problemTorrents, filteredTorrents });
  const handleQueueDragEnd = useCallback<(event: DragEndEvent) => void>((event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) return;
    moveTorrentOrderTo(Number(active.id), Number(over.id));
  }, []);
  const visibleIds = useMemo<number[]>(() => pagedTorrents.map((t) => t.id), [pagedTorrents]);
  const expandedIds = useMemo<Set<number>>(
    () => new Set(visibleIds.filter((id) => expanded.has(id))),
    [visibleIds, expanded],
  );

  return {
    queryClient,
    torrentsLoading,
    torrents,
    limits,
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
    queueSensors,
    filteredTorrents,
    total,
    from,
    to,
    lastPage,
    queueRank,
    pagedTorrents,
    problemTorrents,
    selectedTorrents,
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
    handleMoveQueueItem,
    handleQueueDragEnd,
    visibleIds,
    expandedIds,
  };
}

function useLogicPart4() {
  const {
    queryClient,
    torrentsLoading,
    torrents,
    limits,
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
    queueSensors,
    filteredTorrents,
    total,
    from,
    to,
    lastPage,
    queueRank,
    pagedTorrents,
    problemTorrents,
    selectedTorrents,
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
    handleMoveQueueItem,
    handleQueueDragEnd,
    visibleIds,
    expandedIds,
  } = useLogicPart3();
  const {
    files: torrentFilesMap,
    errors: torrentFilesErrors,
    requestRefresh,
  } = useTorrentFilesMap(visibleIds, 5000, expandedIds);

  useFolderChanged(
    (payload) => {
      const ids = new Set<number>();

      for (const change of payload.changes) {
        for (const torrent of torrents) {
          if (torrent.save_dir && isSameOrInside(torrent.save_dir, change.path)) {
            ids.add(torrent.id);
          }
        }
      }

      if (ids.size > 0) requestRefresh([...ids]);
    },
    { errorTag: "torrent" },
  );
  const torrentNames = useMemo<string[]>(() => torrents.map((torrent) => torrent.name), [torrents]);

  useEffect(() => {
    if (page > lastPage) {
      navigate({ search: (prev) => ({ ...prev, page: lastPage }), replace: true });
    }
  }, [page, lastPage, navigate]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [listRef]);

  const summary = useMemo<{
    active: number;
    seeding: number;
    peers: number;
    download: number;
    upload: number;
  }>(() => {
    const { active, seeding } = countLiveTorrents(torrents);

    return {
      active,
      seeding,
      peers: torrents.reduce((total, item) => total + item.peers_connected, 0),
      download: torrents.reduce((total, item) => total + item.download_speed, 0),
      upload: torrents.reduce((total, item) => total + item.upload_speed, 0),
    };
  }, [torrents]);

  useTauriEvent<{ paths: string[] }>(
    "tauri://drag-drop",
    (event) => {
      const files = event.payload.paths.filter((path) => path.toLowerCase().endsWith(".torrent"));

      if (files.length > 0) queueTorrentFiles(files);
    },
    { errorTag: "drag-drop" },
  );

  useEffect(() => {
    const { limits: prefs } = getSettingsSnapshot();

    if (prefs.download !== null || prefs.upload !== null) {
      setSpeedLimits(prefs);
    }
  }, []);

  useEffect(() => {
    const totalDl = torrents.reduce((s, t) => s + t.download_speed, 0);
    const totalUl = torrents.reduce((s, t) => s + t.upload_speed, 0);
    const suffix =
      totalDl > 0 || totalUl > 0
        ? ` download ${formatSpeed(totalDl)} upload ${formatSpeed(totalUl)}`
        : "";
    const next = `iluhaAnime${suffix}`;

    if (document.title !== next) document.title = next;
  }, [torrents]);

  return {
    queryClient,
    torrentsLoading,
    torrents,
    limits,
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
    queueSensors,
    filteredTorrents,
    total,
    from,
    to,
    lastPage,
    queueRank,
    pagedTorrents,
    problemTorrents,
    selectedTorrents,
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
    handleMoveQueueItem,
    handleQueueDragEnd,
    torrentFilesMap,
    torrentFilesErrors,
    torrentNames,
    summary,
  };
}
