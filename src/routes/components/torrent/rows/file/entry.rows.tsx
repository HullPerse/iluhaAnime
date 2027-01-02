import type { TorrentFileEntryProps } from "@/types/ui/torrent/file/list";

import { TorrentFileRow } from "@/routes/components/torrent/rows/file.rows";

export function TorrentFileEntry({
  file,
  depth,
  virtualStart,
  type,
  treeRows,
  anchorPath,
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
}: TorrentFileEntryProps) {
  return (
    <TorrentFileRow
      file={file}
      depth={depth}
      virtualStart={virtualStart}
      type={type}
      rows={treeRows}
      anchorPath={anchorPath}
      checked={file.selected || file.completed}
      onToggleFile={
        onFilePriorityChange
          ? () => handleToggleFile(file.index, file.completed, file.selected)
          : undefined
      }
      queueMap={queueMap}
      extraFiles={extraFiles}
      path={path}
      onDeleteExtraFile={
        type === "player" && infoHash
          ? (extra) => selection.requestOne({ path: extra.fullPath, name: extra.name })
          : undefined
      }
      onUpscaleDone={onUpscaleDone}
      onPlay={onPlay}
      onOpenInApp={onOpenInApp}
      nativeTorrent={infoHash ? { id: torrentId, infoHash } : undefined}
      onRedownload={onRedownload}
      selection={selection.row({
        path: file.fullPath ?? file.name,
        name: file.displayName,
        index: file.index >= 0 ? file.index : undefined,
      })}
      sequential={sequentialFile === file.index}
      queuePosition={queuePositions?.get(file.index)}
    />
  );
}
