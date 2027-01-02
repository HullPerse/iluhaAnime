import { useVirtualizer } from "@tanstack/react-virtual";
import { TORRENT_LIST_MAX_HEIGHT } from "@/config/torrent/torrents.config";
import type { TorrentFileListProps } from "@/types/ui/torrent/file/list";

import { TorrentFileEntry } from "@/routes/components/torrent/rows/file/entry.rows";
import { FolderRow } from "@/routes/components/torrent/rows/folder.rows";

export function TorrentFileList({
  scrollRef,
  listHeight,
  handleFocus,
  flatItems,
  files,
  open,
  type,
  treeRows,
  anchorPath,
  toggle,
  handleToggleFolder,
  onFilePriorityChange,
  handleToggleFile,
  queueMap,
  extraFiles,
  path,
  infoHash,
  torrentId,
  selection,
  onUpscaleDone,
  onPlay,
  onOpenInApp,
  onRedownload,
  sequentialFile,
  queuePositions,
}: TorrentFileListProps) {
  const virtualizer = useVirtualizer({
    count: flatItems.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 20,
    overscan: 20,
  });

  return (
    <div
      ref={scrollRef}
      data-virtual-list
      data-tree-root
      data-torrent-file-list
      className="windows95-border bg-field h-fit overflow-y-auto py-0.5"
      style={{
        maxHeight: listHeight ?? TORRENT_LIST_MAX_HEIGHT,
        minHeight: listHeight,
      }}
      onFocus={handleFocus}
    >
      <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((vItem) => {
          const item = flatItems[vItem.index];

          if (!item) return null;

          if (item.kind === "folder") {
            const key = item.node.name + item.depth;

            return (
              <FolderRow
                key={`folder-${item.node.name}-${item.depth}-${vItem.index}`}
                node={item.node}
                depth={item.depth}
                virtualStart={vItem.start}
                files={files}
                isOpen={open.has(key)}
                type={type}
                treePath={key}
                rows={treeRows}
                anchorPath={anchorPath}
                onToggleFolder={() => toggle(key)}
                onToggleSelection={handleToggleFolder}
              />
            );
          }

          const { file } = item;

          return (
            <TorrentFileEntry
              key={file.index}
              file={file}
              depth={item.depth}
              virtualStart={vItem.start}
              type={type}
              treeRows={treeRows}
              anchorPath={anchorPath}
              onFilePriorityChange={onFilePriorityChange}
              handleToggleFile={handleToggleFile}
              queueMap={queueMap}
              extraFiles={extraFiles}
              path={path}
              infoHash={infoHash}
              torrentId={torrentId}
              selection={selection}
              onUpscaleDone={onUpscaleDone}
              onPlay={onPlay}
              onOpenInApp={onOpenInApp}
              onRedownload={onRedownload}
              sequentialFile={sequentialFile}
              queuePositions={queuePositions}
            />
          );
        })}
      </div>
    </div>
  );
}
