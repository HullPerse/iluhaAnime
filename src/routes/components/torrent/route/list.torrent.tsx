import { DndContext } from "@dnd-kit/core";
import { PackageOpen, Plus, SortAsc, SortDesc } from "lucide-react";

import { EmptyState } from "@/components/shared/state/empty.state";
import { Skeleton } from "@/components/shared/state/skeleton.state";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { NO_TORRENT_FILES } from "@/config/system/common.config";
import type { TorrentRenderProps } from "@/types/ui/torrent/route";

import TorrentNameFilter from "@/routes/components/torrent/filter.torrent";
import { TorrentRow } from "@/routes/components/torrent/row.torrent";
import { TorrentSelectionBar } from "@/routes/components/torrent/sections/selection.sections";

export function TorrentList({ route, actions }: TorrentRenderProps) {
  return (
    <>
      <section className="windows95-active-border bg-primary flex flex-wrap items-center gap-2 p-1">
        <TorrentNameFilter
          className="ml-2"
          names={route.torrentNames}
          query={route.filterQuery}
          onQueryChange={route.handleFilterQuery}
        />
        <Select
          className="h-6 w-24"
          value={route.sortBy}
          onChange={actions.handleSetSort}
          options={[
            { value: "name", label: route.t("torrent.sort.name") },
            { value: "size", label: route.t("torrent.sort.size") },
            { value: "progress", label: route.t("torrent.sort.progress") },
            { value: "speed", label: route.t("torrent.sort.speed") },
            { value: "custom", label: route.t("torrent.sort.custom") },
          ]}
        />
        <Button
          size="icon"
          className="size-5"
          onClick={route.handleToggleSortDir}
          disabled={route.sortBy === "custom"}
          hint={route.sortAsc ? route.t("torrent.sort.asc") : route.t("torrent.sort.desc")}
        >
          {route.sortAsc ? <SortAsc className="size-3" /> : <SortDesc className="size-3" />}
        </Button>
        <Button className="windows95-text flex items-center" onClick={actions.handleClick}>
          <Plus className="size-4" />
          {route.t("torrent.add.magnet")}
        </Button>
        <Button className="windows95-text flex items-center" onClick={actions.handleButtonClick}>
          {route.t("torrent.create.confirm")}
        </Button>
        <Button
          className="windows95-text flex items-center"
          disabled={route.bulkBusy || route.problemTorrents.length === 0}
          onClick={actions.handleRunBulk}
          hint={route.bulkRecheckErrsTitle}
        >
          {route.t("torrent.bulk.recheck.errors")}
        </Button>
      </section>

      {route.torrentsLoading && route.total === 0 && (
        <section
          aria-busy
          className="windows95-border bg-primary flex min-h-0 w-full flex-1 items-center justify-center p-1"
        >
          <Skeleton rows={8} className="w-full" rowClassName="h-8" />
        </section>
      )}
      {!route.torrentsLoading && route.total === 0 && (
        <EmptyState
          icon={PackageOpen}
          title={route.t(route.filterQuery.trim() ? "common.no.results" : "torrent.empty.title")}
          hint={route.filterQuery.trim() ? undefined : route.t("torrent.empty.hint")}
          framed={false}
        />
      )}
      {route.total > 0 && (
        <DndContext sensors={route.queueSensors} onDragEnd={route.handleQueueDragEnd}>
          <section
            ref={route.listRef}
            className="windows95-border bg-primary scroll-edge-fade flex min-h-0 w-full flex-1 scrollbar-gutter-stable flex-col gap-1 overflow-y-auto p-1"
          >
            {route.pagedTorrents.map((item) => (
              <TorrentRow
                key={item.id}
                item={item}
                files={route.torrentFilesMap[item.id] ?? NO_TORRENT_FILES}
                filesError={route.torrentFilesErrors[item.id]}
                isExpanded={route.expanded.has(item.id)}
                selected={route.selected.has(item.id)}
                busy={route.opInFlight[item.id] !== undefined}
                queueIndex={route.queueRank.get(item.id) ?? 0}
                queueTotal={route.filteredTorrents.length}
                queueEnabled={route.sortBy === "custom"}
                onMoveQueue={route.handleMoveQueueItem}
                onToggleExpand={actions.handleToggleExpanded}
                onSelectChange={actions.handleToggleSelected}
              />
            ))}
          </section>
        </DndContext>
      )}
      {route.selected.size > 0 && (
        <TorrentSelectionBar
          count={route.selected.size}
          busy={route.bulkBusy}
          onPause={actions.handlePause}
          onResume={actions.handleResume}
          onRecheck={actions.handleRecheck}
          onDelete={actions.handleRequestRemove}
          onTrackers={route.openTrackers}
          onLimits={route.openLimits}
          onSelectAll={actions.handleSetSelected}
          onClear={actions.handleClear}
        />
      )}
    </>
  );
}
