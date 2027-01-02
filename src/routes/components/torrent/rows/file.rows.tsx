import type { FileSelectionRow, TorrentFileRowProps } from "@/types/ui/torrent/file/rows";
import { openPath } from "@tauri-apps/plugin-opener";
import { FolderOpen, Monitor, Play, Search, Wand2 } from "lucide-react";
import { useRef } from "react";
import type { MouseEvent } from "react";
import { useI18n } from "@/hooks/i18n.hook";
import { clickRowActionButton } from "@/lib/core/hotkeys/dispatch.hotkeys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { openNativeLocal } from "@/lib/player/playback.utils";
import { parseMediaPath } from "@hullperse/hp_utils/media/parse";
import { useCell } from "@hullperse/hp_utils/react";
import { resolveRowActions, resolvePlayerRowTgt } from "@/lib/torrent/torrent.file.row.utils";
import { setAnilistSearchQuery } from "@/store/search.store";
import { settingsAtoms } from "@/store/settings.store";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import type { TorrentTreeFile } from "@/types/torrent/torrent";
import { TorrentRowShell } from "@/routes/components/torrent/rows/file/shell.file";
import FileSelect from "@/routes/components/torrent/rows/file/select.rows";
import FileMeta from "@/routes/components/torrent/rows/file/meta.rows";

function fileSelectionEntries(selection: FileSelectionRow) {
  return selection?.entries ?? [];
}

function fileSelectionOnly(selection: FileSelectionRow) {
  return selection?.entries.slice(1) ?? null;
}

function resolveFileRow({
  file,
  type,
  path,
  queueMap,
  audioExtensions,
  subtitleExtensions,
  onOpenInApp,
}: {
  file: TorrentTreeFile;
  type: "torrent" | "player";
  path: string | undefined;
  queueMap: Map<string, string>;
  audioExtensions: readonly string[];
  subtitleExtensions: readonly string[];
  onOpenInApp: ((fullPath: string) => void) | undefined;
}) {
  const fullPath = file.fullPath;
  const trackExts = new Set([...audioExtensions, ...subtitleExtensions]);
  const { resolvedPath, track, busy } = resolvePlayerRowTgt(
    file,
    fullPath,
    path,
    queueMap,
    trackExts,
  );
  const interactions = resolveRowActions({
    type,
    track,
    busy,
    completed: file.completed,
    exists: file.exists,
    resolvedPath,
    saveDir: path,
    onOpenInApp,
  });

  return { fullPath, resolvedPath, track, busy, interactions };
}

function openPlayerSearch(
  type: "torrent" | "player",
  track: boolean,
  resolvedPath: string | undefined,
  file: TorrentTreeFile,
) {
  if (type !== "player" || track) return;
  setAnilistSearchQuery(parseMediaPath(resolvedPath ?? file.displayName).searchTitle);
}

function handleRowContextMenu({
  event,
  interactive,
  track,
  busy,
  file,
  resolvedPath,
  onOpenInApp,
}: {
  event: MouseEvent;
  interactive: boolean;
  track: boolean;
  busy: boolean;
  file: TorrentTreeFile;
  resolvedPath: string | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
}): void {
  if (!interactive || !(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  event.stopPropagation();

  const condition = track || busy || !file.completed || !file.exists || !resolvedPath;

  if (condition) return;
  onOpenInApp?.(resolvedPath);
}

export function TorrentFileRow({
  file,
  depth,
  virtualStart,
  type,
  rows,
  anchorPath,
  checked,
  onToggleFile,
  queueMap,
  extraFiles,
  path,
  onDeleteExtraFile,
  onUpscaleDone,
  onPlay,
  onOpenInApp,
  nativeTorrent,
  onRedownload,
  sequential,
  queuePosition,
  selection,
}: TorrentFileRowProps) {
  const { t } = useI18n();
  const parseTitles = useCell(settingsAtoms.parseTitlesTorrent);
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);
  const { fullPath, resolvedPath, track, busy, interactions } = resolveFileRow({
    file,
    type,
    path,
    queueMap,
    audioExtensions,
    subtitleExtensions,
    onOpenInApp,
  });
  const openSearch = () => openPlayerSearch(type, track, resolvedPath, file);

  const rootRef = useRef<HTMLDivElement>(null);

  const entryDisabled = !file.exists || busy;
  const clickOwn = (name: "external" | "builtin" | "upscale"): void => {
    clickRowActionButton(rootRef.current, name);
  };

  const fileSelection = busy ? undefined : selection;
  const menuEntries: ContextMenuEntry[] | null = interactions.interactive
    ? [
        {
          kind: "item",
          id: "external",
          label: "player.folder.open.media.player",
          icon: Monitor,
          disabled: entryDisabled,
          onSelect: () => clickOwn("external"),
        },
        {
          kind: "item",
          id: "builtin",
          label: "player.folder.open.iluha.player",
          icon: Play,
          disabled: entryDisabled,
          onSelect: () => clickOwn("builtin"),
        },
        {
          kind: "item",
          id: "native-preview",
          label: "player.folder.open.native.preview",
          icon: Play,
          disabled: entryDisabled || !file.completed || !resolvedPath,
          onSelect: () => {
            if (resolvedPath) ignore(openNativeLocal(resolvedPath, undefined, nativeTorrent));
          },
        },
        {
          kind: "item",
          id: "search",
          label: "player.folder.search.anilist",
          icon: Search,
          onSelect: openSearch,
        },
        {
          kind: "item",
          id: "reveal",
          label: "player.files.open.folder",
          icon: FolderOpen,
          disabled: !path,
          onSelect: () => {
            if (path) openPath(path);
          },
        },
        {
          kind: "item",
          id: "upscale",
          label: "player.upscale.title",
          icon: Wand2,
          disabled: entryDisabled,
          onSelect: () => clickOwn("upscale"),
        },
        ...fileSelectionEntries(fileSelection),
      ]
    : fileSelectionOnly(fileSelection);
  const handleCtrlContextMenu = (event: MouseEvent): void => {
    handleRowContextMenu({
      event,
      interactive: interactions.interactive,
      track,
      busy,
      file,
      resolvedPath,
      onOpenInApp,
    });
  };

  return (
    <TorrentRowShell
      rootRef={rootRef}
      rowKey={`file:${file.index}`}
      depth={depth}
      virtualStart={virtualStart}
      type={type}
      completed={file.completed}
      rows={rows}
      anchorPath={anchorPath}
      onSelectClick={fileSelection?.onClick}
    >
      <FileSelect
        fileSelection={fileSelection}
        file={file}
        onToggleFile={onToggleFile}
        checked={checked}
        interactions={interactions}
        openSearch={openSearch}
        type={type}
        track={track}
        busy={busy}
        resolvedPath={resolvedPath}
        path={path}
        onOpenInApp={onOpenInApp}
        menuEntries={menuEntries}
        handleCtrlContextMenu={handleCtrlContextMenu}
        parseTitles={parseTitles}
        fullPath={fullPath}
        t={t}
        sequential={sequential}
      />

      <FileMeta
        queuePosition={queuePosition}
        file={file}
        t={t}
        type={type}
        onRedownload={onRedownload}
        fullPath={fullPath}
        path={path}
        queueMap={queueMap}
        extraFiles={extraFiles}
        onDeleteExtraFile={onDeleteExtraFile}
        onUpscaleDone={onUpscaleDone}
        onPlay={onPlay}
        onOpenInApp={onOpenInApp}
        track={track}
        openSearch={openSearch}
      />
    </TorrentRowShell>
  );
}
