import { EyeOff, FileVideo, Search, X } from "lucide-react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { playerVisibility } from "@/lib/player/player.visibility.utils";
import type { PlayerFilesProps } from "@/types/ui/player";

import CategoryView from "@/routes/components/player/category.player";
import { DraggableFolder } from "@/routes/components/player/draggable/folder.draggable";
import { DraggableTorrent } from "@/routes/components/player/draggable/torrent.draggable";
import FFMPEG from "@/routes/components/player/ffmpeg.player";
import OpenUrl from "@/routes/components/player/open.url.player";
import QueuePanel from "@/routes/components/player/queue.player";
import FolderScanProgress from "@/routes/components/player/scan.player";
import { QueueStrip } from "@/routes/components/player/strip.player";

export function PlayerLibraryFiles({
  openFolder,
  activeScan,
  t,
  handleCreateCategory,
  handleOpenFile,
  openingFile,
  setShowHiddenItems,
  ffmpegStatus,
  setFfmpegOverride,
  scanProgress,
  folderTrees,
  field,
  search,
  setSearch,
  queueOpen,
  setQueueOpen,
  categories,
  handleRemoveCategory,
  visibleFolderTrees,
  categoryTorrents,
  torrentFilesMap,
  displayTrees,
  removeFolder,
  savedFolderPathSet,
  filteredTorrents,
  expanded,
  torrentPendingIds,
  handleToggleExpanded,
}: PlayerFilesProps) {
  return (
    <>
      <section className="ui-toolbar ui-panel w-full">
        <Button onClick={openFolder} disabled={activeScan !== null}>
          <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4" />
          {t("player.route.add.folder")}
        </Button>{" "}
        <Button onClick={handleCreateCategory}>
          <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4" />
          {t("player.route.create.category")}
        </Button>
        <Button onClick={handleOpenFile} loading={openingFile}>
          <FileVideo className="size-4" />
          {t("player.route.open.file")}
        </Button>
        <OpenUrl />
        <Button
          size="icon"
          hint={t("player.visibility.manage")}
          onClick={() => setShowHiddenItems(true)}
          className="size-6"
        >
          <EyeOff className="size-3" />
        </Button>
      </section>

      {activeScan !== null && <FolderScanProgress scan={activeScan} />}

      <section className="ui-toolbar ui-panel w-full">
        <FFMPEG status={ffmpegStatus} setStatus={setFfmpegOverride} />
        <span className="text-hint ml-auto text-xs">v9.0</span>
      </section>

      {scanProgress === null && folderTrees.length > 0 && (
        <section className="ui-panel p-1">
          <div className="flex items-center gap-1">
            <Search className="text-hint size-4" />
            <InlineAutoInput
              className="font-bold"
              placeholder={t("player.route.search.folders")}
              data-main-search
              {...field.inputProps}
            />
            {search && (
              <Button
                size="icon"
                className="h-5 w-5"
                hint={t("player.route.search.clear")}
                onClick={() => setSearch("")}
              >
                <X />
              </Button>
            )}
          </div>
        </section>
      )}

      <QueuePanel open={queueOpen} onToggle={() => setQueueOpen((value) => !value)} />

      {categories.length > 0 && (
        <section className="windows95-text flex w-full flex-col gap-2">
          {[...categories]
            .sort((a, b) => a.order - b.order)
            .map((cat) => (
              <CategoryView
                key={cat.id}
                categoryId={cat.id}
                onRemoveCategory={handleRemoveCategory}
                folderTrees={visibleFolderTrees}
                torrents={categoryTorrents}
                torrentFilesMap={torrentFilesMap}
                onHideFolder={playerVisibility.hidePlayerFolder}
                onHideTorrent={playerVisibility.hidePlayerTorrent}
              />
            ))}
        </section>
      )}

      {scanProgress === null && displayTrees.length > 0 && (
        <section className="windows95-text flex w-full flex-col gap-2">
          {displayTrees.map((tree) => (
            <DraggableFolder
              key={tree.path}
              tree={tree}
              onRemove={removeFolder}
              onHide={playerVisibility.hidePlayerFolder}
              canDropTorrent={savedFolderPathSet.has(tree.path)}
            />
          ))}
        </section>
      )}

      {scanProgress === null &&
        filteredTorrents.map((item) => (
          <DraggableTorrent
            key={item.id}
            item={item}
            files={torrentFilesMap[item.id]}
            isExpanded={expanded.has(item.id)}
            torrentLoading={torrentPendingIds.has(item.id)}
            onToggleExpand={handleToggleExpanded}
            onHide={playerVisibility.hidePlayerTorrent}
          />
        ))}
      <QueueStrip />
    </>
  );
}
