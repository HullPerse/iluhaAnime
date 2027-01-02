import type { TorrentTreeFile, TorrTreeFileWithPath } from "@/types/torrent/torrent";
import { useRef, useState, useCallback, useMemo } from "react";

import { useTorrentFileTree } from "@/hooks/torrent/file/tree.hook";
import { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import FileSelection from "@/routes/components/player/file.selection.player";
import { mediaFileExtension } from "@hullperse/hp_utils/media/parse";
import { useCell } from "@hullperse/hp_utils/react";
import { buildTorrentTree, flattenTorrentTree } from "@/lib/torrent/torrent.tree.utils";
import { TorrentFileList } from "@/routes/components/torrent/rows/list.rows";
import { settingsAtoms } from "@/store/settings.store";
import { upscaleItems } from "@/store/upscale.store";
import type { FilePriority, TorrentFileInfo } from "@/types/torrent/torrent";

function TorrentFilesSection({
  id,
  infoHash,
  files,
  onToggle,
  type,
  path,
  listHeight,
  onFilePriorityChange,
  onResume,
  extraFiles,
  onUpscaleDone,
  onRedownload,
  onPlay,
  onOpenInApp,
  sequentialFile,
  queuePositions,
}: {
  id: number;
  infoHash?: string;
  files: TorrentFileInfo[];
  type: "torrent" | "player";
  path?: string;
  listHeight?: number;
  sequentialFile?: number | null;
  queuePositions?: Map<number, number>;
  onToggle?: (id: number, indices: number[]) => void;
  onFilePriorityChange?: (id: number, fileIndices: number[], priority: FilePriority) => void;
  onResume?: () => void;
  extraFiles?: { name: string; size: number; fullPath: string }[];
  onUpscaleDone?: () => void;
  onRedownload?: (fileIndex: number) => void;
  onPlay?: (path: string, name: string) => void;
  onOpenInApp?: (fullPath: string) => void;
}) {
  const showTrackFiles = useCell(settingsAtoms.showTrackFiles);
  const selection = usePlayerFileSelect(type === "player" && infoHash ? { id, infoHash } : null);
  const fileOrder = useCell(settingsAtoms.fileOrder);
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);

  const items = useCell(upscaleItems);

  const queueMap = useMemo<Map<string, string>>(() => {
    const m = new Map<string, string>();

    for (const item of items) {
      m.set(item.filePath, item.status);
    }

    return m;
  }, [items]);

  const [open, setOpen] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  const { nodes: trees, rootFiles } = useMemo<{
    nodes: import("@/types/torrent/torrent").TorrentTreeNode[];
    rootFiles: TorrentTreeFile[];
  }>(() => buildTorrentTree(files, fileOrder), [files, fileOrder]);

  const toggle = useCallback<(key: string) => void>((key: string) => {
    setOpen((prev) => {
      const next = new Set(prev);

      if (next.has(key)) next.delete(key);
      else next.add(key);

      return next;
    });
  }, []);

  const trackExts = useMemo<Set<string>>(
    () => new Set([...audioExtensions, ...subtitleExtensions]),
    [audioExtensions, subtitleExtensions],
  );

  const fileFilter = useMemo<((f: TorrentTreeFile) => boolean) | undefined>(() => {
    if (type !== "player") return;
    const hideTracks = showTrackFiles === "hide" || showTrackFiles === "folders";

    return (f: TorrentTreeFile) => {
      if (!f.completed || (f.priority === "do_not_download" && !f.exists)) return false;

      if (hideTracks) {
        const ext = mediaFileExtension(f.name);

        if (ext && trackExts.has(ext)) return false;
      }

      return true;
    };
  }, [type, showTrackFiles, trackExts]);

  const flatItems = useMemo<import("@/types/torrent/torrent").Item[]>(() => {
    const items = flattenTorrentTree(trees, open, fileFilter, rootFiles);

    if (extraFiles && type === "player") {
      for (const file of extraFiles) {
        const extraIndex = -(2000 + items.length);
        const extraFile: TorrTreeFileWithPath = {
          index: extraIndex,
          name: file.name,
          displayName: file.name,
          size: file.size,
          progress_bytes: file.size,
          on_disk_bytes: file.size,
          completed: true,
          selected: false,
          priority: "normal",
          exists: true,
          fullPath: file.fullPath,
        };
        items.push({ kind: "file", file: extraFile, depth: 0 });
      }
    }

    return items;
  }, [trees, open, fileFilter, rootFiles, extraFiles, type]);

  const { treeRows, anchorPath, handleToggleFile, handleToggleFolder, handleFocus } =
    useTorrentFileTree({
      flatItems,
      open,
      scrollRef,
      toggle,
      onFilePriorityChange,
      id,
      onResume,
      onToggle,
      files,
    });

  return (
    <>
      {type === "player" && infoHash && <FileSelection selection={selection} />}
      <TorrentFileList
        scrollRef={scrollRef}
        listHeight={listHeight}
        handleFocus={handleFocus}
        flatItems={flatItems}
        files={files}
        open={open}
        type={type}
        treeRows={treeRows}
        anchorPath={anchorPath}
        toggle={toggle}
        handleToggleFolder={handleToggleFolder}
        onFilePriorityChange={onFilePriorityChange}
        handleToggleFile={handleToggleFile}
        queueMap={queueMap}
        extraFiles={extraFiles}
        path={path}
        infoHash={infoHash}
        torrentId={id}
        selection={selection}
        onUpscaleDone={onUpscaleDone}
        onPlay={onPlay}
        onOpenInApp={onOpenInApp}
        onRedownload={onRedownload}
        sequentialFile={sequentialFile}
        queuePositions={queuePositions}
      />
    </>
  );
}

export default TorrentFilesSection;
