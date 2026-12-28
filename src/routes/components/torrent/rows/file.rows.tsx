import type { FileSelectionRow } from "@/types/ui/file.rows";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  ArrowDownNarrowWide,
  FolderOpen,
  Monitor,
  Play,
  RefreshCw,
  Search,
  Wand2,
} from "lucide-react";
import { useCallback, useRef } from "react";
import type { MouseEvent } from "react";

import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { clickRowActionButton } from "@/lib/core/hotkeys/dispatch.hotkeys.utils";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { parseMediaPath } from "@hullperse/hp_utils/media/parse";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { useCell } from "@hullperse/hp_utils/react";
import {
  handlePlayerCtxMenu,
  onDiskTitle,
  resolveRowActions,
  resolvePlayerRowTgt,
} from "@/lib/torrent/torrent.file.row.utils";
import { setAnilistSearchQuery } from "@/store/search.store";
import { settingsAtoms } from "@/store/settings.store";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { TorrentTreeFile, TorrTreeFileWithPath } from "@/types/torrent/torrent";

import { PlayerFileActions } from "@/routes/components/torrent/actions.torrent";
import { FileNameCell } from "@/routes/components/torrent/rows/file/name.cell.file";
import { QueuePosition } from "@/routes/components/torrent/rows/file/queue.position.file";
import { TorrentRowShell } from "@/routes/components/torrent/rows/file/shell.file";

function fileSelectionEntries(selection: FileSelectionRow) {
  return selection?.entries ?? [];
}

function fileSelectionOnly(selection: FileSelectionRow) {
  return selection?.entries.slice(1) ?? null;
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
  onRedownload,
  sequential,
  queuePosition,
  selection,
}: {
  file: TorrentTreeFile;
  depth: number;
  virtualStart: number;
  type: "torrent" | "player";
  rows?: readonly TreeRow[];
  anchorPath?: string | null;
  checked: boolean;
  sequential?: boolean;
  queuePosition?: number;
  onToggleFile?: () => void;
  queueMap: Map<string, string>;
  extraFiles?: { name: string; size: number; fullPath: string }[];
  path?: string;
  onDeleteExtraFile?: (file: { fullPath: string; name: string }) => void;
  onUpscaleDone?: () => void;
  onRedownload?: (fileIndex: number) => void;
  onPlay?: (path: string, name: string) => void;
  onOpenInApp?: (fullPath: string) => void;
  selection?: FileSelectionRow;
}) {
  const { t } = useI18n();
  const parseTitles = useCell(settingsAtoms.parseTitlesTorrent);
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);
  const fullPath = (file as TorrTreeFileWithPath).fullPath;
  const trackExts = new Set([...audioExtensions, ...subtitleExtensions]);
  const target = resolvePlayerRowTgt(file, fullPath, path, queueMap, trackExts);
  const { resolvedPath, track, busy } = target;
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
  const openSearch = () => {
    if (type !== "player" || track) return;
    setAnilistSearchQuery(parseMediaPath(resolvedPath ?? file.displayName).searchTitle);
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const rowKey = `file:${file.index}`;

  const entryDisabled = !file.exists || busy;
  const clickOwn = useCallback<(name: "external" | "builtin" | "upscale") => void>(
    (name: "external" | "builtin" | "upscale"): void => {
      clickRowActionButton(rootRef.current, name);
    },
    [],
  );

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
    if (!interactions.interactive || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.stopPropagation();

    const condition = track || busy || !file.completed || !file.exists || !resolvedPath;

    if (condition) return;
    onOpenInApp?.(resolvedPath);
  };

  return (
    <TorrentRowShell
      rootRef={rootRef}
      rowKey={rowKey}
      depth={depth}
      virtualStart={virtualStart}
      type={type}
      completed={file.completed}
      rows={rows}
      anchorPath={anchorPath}
      onSelectClick={fileSelection?.onClick}
    >
      <renderParts.part1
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

      <renderParts.part2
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

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  fileSelection,
  file,
  onToggleFile,
  checked,
  interactions,
  openSearch,
  type,
  track,
  busy,
  resolvedPath,
  path,
  onOpenInApp,
  menuEntries,
  handleCtrlContextMenu,
  parseTitles,
  fullPath,
  t,
  sequential,
}: {
  fileSelection: FileSelectionRow | undefined;
  file: import("@/types/torrent/torrent").TorrentTreeFile;
  onToggleFile: (() => void) | undefined;
  checked: boolean;
  interactions: import("@/types/core/file.rows").FileRowInteractions;
  openSearch: () => void;
  type: "player" | "torrent";
  track: boolean;
  busy: boolean;
  resolvedPath: string | undefined;
  path: string | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  menuEntries: import("@/types/ui/context.menu").ContextMenuEntry[] | null;
  handleCtrlContextMenu: (event: MouseEvent) => void;
  parseTitles: boolean;
  fullPath: string;
  t: ReturnType<typeof useI18n>["t"];
  sequential: boolean | undefined;
}) {
  return (
    <>
      {fileSelection?.checked !== undefined && (
        <Checkbox
          checked={fileSelection.checked}
          onChange={fileSelection.handleToggle}
          aria-label={file.displayName}
        />
      )}
      {onToggleFile && (
        <Checkbox
          checked={checked}
          onChange={onToggleFile}
          disabled={file.completed}
          className="size-3"
          data-vim-target="file-check"
          aria-label={file.displayName}
        />
      )}

      <ImageComponent src="/images/w2k_wmp_11.ico" alt="" className="size-4" />

      <FileNameCell
        title={file.displayName}
        interactions={interactions}
        onActivate={openSearch}
        onOpenFolder={(e) => {
          handlePlayerCtxMenu(e, {
            type,
            track,
            busy,
            completed: file.completed,
            exists: file.exists,
            resolvedPath,
            saveDir: path,
            onOpenInApp,
          });
        }}
        menuEntries={menuEntries}
        onCtrlContextMenu={handleCtrlContextMenu}
      >
        {type === "player" && parseTitles
          ? formatParsedTitle(fullPath ?? file.displayName, t)
          : file.displayName}
      </FileNameCell>

      {sequential && (
        <span
          className="text-secondary shrink-0"
          title={t("torrent.sequential.current")}
          data-testid="torrent-file-sequential"
        >
          <ArrowDownNarrowWide className="size-3.5" />
        </span>
      )}
    </>
  );
}

function renderPart2({
  queuePosition,
  file,
  t,
  type,
  onRedownload,
  fullPath,
  path,
  queueMap,
  extraFiles,
  onDeleteExtraFile,
  onUpscaleDone,
  onPlay,
  onOpenInApp,
  track,
  openSearch,
}: {
  queuePosition: number | undefined;
  file: import("@/types/torrent/torrent").TorrentTreeFile;
  t: ReturnType<typeof useI18n>["t"];
  type: "player" | "torrent";
  onRedownload: ((fileIndex: number) => void) | undefined;
  fullPath: string;
  path: string | undefined;
  queueMap: Map<string, string>;
  extraFiles: { name: string; size: number; fullPath: string }[] | undefined;
  onDeleteExtraFile: ((file: { fullPath: string; name: string }) => void) | undefined;
  onUpscaleDone: (() => void) | undefined;
  onPlay: ((path: string, name: string) => void) | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  track: boolean;
  openSearch: () => void;
}) {
  return (
    <>
      <QueuePosition position={queuePosition} />

      {file.selected && !file.completed && file.size > 0 && (
        <ProgressBar
          className="ml-1 h-3 w-10 shrink-0"
          value={file.progress_bytes}
          max={file.size}
          ariaLabel={file.displayName}
        />
      )}

      <span
        className="text-hint min-w-16 shrink-0 text-right whitespace-nowrap tabular-nums"
        title={onDiskTitle(file, t)}
      >
        {formatBytes(file.size)}
      </span>

      {type === "torrent" && file.completed && !file.exists && onRedownload && (
        <Button
          hint={t("torrent.redownload")}
          size="icon"
          className="size-4"
          onClick={() => onRedownload(file.index)}
        >
          <RefreshCw className="size-3" />
        </Button>
      )}

      {type === "player" && (
        <PlayerFileActions
          file={file}
          fullPath={fullPath}
          path={path}
          queueMap={queueMap}
          extraFiles={extraFiles}
          onDeleteExtraFile={onDeleteExtraFile}
          onUpscaleDone={onUpscaleDone}
          onPlay={onPlay}
          onOpenInApp={onOpenInApp}
          track={track}
          onSearch={openSearch}
        />
      )}
    </>
  );
}
