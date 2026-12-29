import { DndContext, DragOverlay } from "@dnd-kit/core";

import { playerDropCollision } from "@/hooks/player/drag.hook";
import { usePlayerLibraryState } from "@/hooks/player/library/state.hook";
import { usePlayerRouteData } from "@/hooks/player/route.hook";
import { playerVisibility } from "@/lib/player/player.visibility.utils";

import { DragOverlayItem } from "@/routes/components/player/draggable/overlay.draggable";
import { DeleteCategoryDialog } from "@/routes/components/player/library/category/delete.library";
import { PlayerLibraryFiles } from "@/routes/components/player/library/files.library";
import MoveTorrent from "@/routes/components/player/move.torrent.player";
import PlayerVisibilityModal from "@/routes/components/player/visibility.player";

function PlayerRoute() {
  const {
    t,
    openingFile,
    setOpeningFile,
    torrents,
    activeScan,
    folderTrees,
    openFolder,
    removeFolder,
    savedFolderPaths,
    scanProgress,
    search,
    setSearch,
    expanded,
    setExpanded,
    videoExtensions,
    hiddenPlayerFolders,
    hiddenPlayerTorrents,
    savedFolderPathSet,
    pendingDeleteCategory,
    setPendDeleteCat,
    drag,
    showHiddenItems,
    setShowHiddenItems,
    queueOpen,
    setQueueOpen,
    visibleFolderTrees,
    field,
    displayTrees,
    filteredTorrents,
    categoryTorrents,
  } = usePlayerLibraryState();

  const {
    hiddenFolderItems,
    hiddenTorrentItems,
    ffmpegStatus,
    setFfmpegOverride,
    torrentFilesMap,
    torrentPendingIds,
    categories,
    handleToggleExpanded,
    handleCreateCategory,
    handleRemoveCategory,
    handleOpenFile,
  } = usePlayerRouteData({
    t,
    setOpeningFile,
    torrents,
    folderTrees,
    hiddenPlayerFolders,
    hiddenPlayerTorrents,
    savedFolderPaths,
    expanded,
    setExpanded,
    videoExtensions,
    setPendDeleteCat,
  });

  return (
    <DndContext
      sensors={drag.sensors}
      onDragStart={drag.handleDragStart}
      onDragEnd={drag.handleDragEnd}
      collisionDetection={playerDropCollision}
      onDragCancel={drag.handleDragCancel}
    >
      <div className="flex h-full w-full flex-col gap-1 overflow-y-auto">
        <PlayerLibraryFiles
          openFolder={openFolder}
          activeScan={activeScan}
          t={t}
          handleCreateCategory={handleCreateCategory}
          handleOpenFile={handleOpenFile}
          openingFile={openingFile}
          setShowHiddenItems={setShowHiddenItems}
          ffmpegStatus={ffmpegStatus}
          setFfmpegOverride={setFfmpegOverride}
          scanProgress={scanProgress}
          folderTrees={folderTrees}
          field={field}
          search={search}
          setSearch={setSearch}
          queueOpen={queueOpen}
          setQueueOpen={setQueueOpen}
          categories={categories}
          handleRemoveCategory={handleRemoveCategory}
          visibleFolderTrees={visibleFolderTrees}
          categoryTorrents={categoryTorrents}
          torrentFilesMap={torrentFilesMap}
          displayTrees={displayTrees}
          removeFolder={removeFolder}
          savedFolderPathSet={savedFolderPathSet}
          filteredTorrents={filteredTorrents}
          expanded={expanded}
          torrentPendingIds={torrentPendingIds}
          handleToggleExpanded={handleToggleExpanded}
        />
        <DeleteCategoryDialog
          pendingDeleteCategory={pendingDeleteCategory}
          setPendDeleteCat={setPendDeleteCat}
        />
      </div>

      {drag.activeDrag && (
        <DragOverlay>
          <DragOverlayItem name={drag.activeDrag.name} />
        </DragOverlay>
      )}

      {drag.move && <MoveTorrent move={drag.move} onClose={drag.handleCloseMove} />}

      {showHiddenItems && (
        <PlayerVisibilityModal
          folders={hiddenFolderItems}
          torrents={hiddenTorrentItems}
          onUnhideFolder={playerVisibility.unhidePlayerFolder}
          onUnhideTorrent={playerVisibility.unhidePlayerTorrent}
          onClose={() => setShowHiddenItems(false)}
        />
      )}
    </DndContext>
  );
}

export default PlayerRoute;
