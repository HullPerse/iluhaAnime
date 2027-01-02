import type { MouseEvent as ReactMouseEvent } from "react";
import type { BaseUIEvent } from "@base-ui/react/types";
import { openPath } from "@tauri-apps/plugin-opener";
import { cn } from "cn";
import { FolderOpen, Monitor, Play, Search, Wand2 } from "lucide-react";
import { useCallback, memo, useRef, type ComponentProps } from "react";
import { parseMediaPath } from "@hullperse/hp_utils/media/parse";
import TreeRowNumber from "@/components/shared/tree.number.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import { clickRowActionButton } from "@/lib/core/hotkeys/dispatch.hotkeys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { setAnilistSearchQuery } from "@/store/search.store";
import type { VideoFileEntry } from "@/types/core/fs";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { PlayerTreeItem } from "@/types/player/player.tree";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import FileMain from "@/routes/components/player/folder/file/main.file";
import FileActions from "@/routes/components/player/folder/file/actions.file";

function getFileSelection(
  file: VideoFileEntry,
  busy: boolean,
  selectRow: ReturnType<typeof usePlayerFileSelect>["row"],
) {
  return file.path && !busy ? selectRow({ path: file.path, name: file.name }) : undefined;
}

function FolderFileRow({
  item,
  start,
  treeRows,
  anchorPath,
  disabled,
  queueStatus,
  parseTitles,
  t,
  builtinTitle,
  externalTitle,
  searchTitle,
  selectRow,
  openInAppPlayer,
  openNativePreview,
}: {
  item: Extract<PlayerTreeItem, { kind: "file" }>;
  start: number;
  treeRows: readonly TreeRow[];
  anchorPath: ComponentProps<typeof TreeRowNumber>["anchorPath"];
  disabled: boolean;
  queueStatus: string | undefined;
  parseTitles: boolean;
  t: ReturnType<typeof useI18n>["t"];
  builtinTitle: string;
  externalTitle: string;
  searchTitle: string;
  selectRow: ReturnType<typeof usePlayerFileSelect>["row"];
  openInAppPlayer: (path: string) => Promise<void>;
  openNativePreview: (path: string) => Promise<void>;
}) {
  const { file } = item;
  const rowRef = useRef<HTMLDivElement>(null);
  const busy = queueStatus === "queued" || queueStatus === "processing";
  const entryDisabled = disabled || busy;
  const fileSelection = getFileSelection(file, busy, selectRow);
  const clickOwnButton = (name: "external" | "builtin" | "search" | "upscale") => {
    if (!file.path) return;
    clickRowActionButton(rowRef.current, name);
  };

  const fileMenuEntries: ContextMenuEntry[] = [
    {
      kind: "item",
      id: "external",
      label: "player.folder.open.media.player",
      icon: Monitor,
      disabled: entryDisabled,
      onSelect: () => clickOwnButton("external"),
    },
    {
      kind: "item",
      id: "builtin",
      label: "player.folder.open.iluha.player",
      icon: Play,
      disabled: entryDisabled,
      onSelect: () => clickOwnButton("builtin"),
    },
    {
      kind: "item",
      id: "native-preview",
      label: "player.folder.open.native.preview",
      icon: Play,
      disabled: entryDisabled || !file.path,
      onSelect: () => {
        if (file.path) ignore(openNativePreview(file.path));
      },
    },
    {
      kind: "item",
      id: "search",
      label: "player.folder.search.anilist",
      icon: Search,
      disabled: entryDisabled,
      onSelect: () => clickOwnButton("search"),
    },
    {
      kind: "item",
      id: "reveal",
      label: "player.files.open.folder",
      icon: FolderOpen,
      disabled: !file.path,
      onSelect: () => {
        if (file.path) openPath(file.path.replace(file.name, ""));
      },
    },
    {
      kind: "item",
      id: "upscale",
      label: "player.upscale.title",
      icon: Wand2,
      disabled: entryDisabled,
      onSelect: () => clickOwnButton("upscale"),
    },
    ...(fileSelection?.entries ?? []),
  ];

  const handleClick = useCallback<(e: ReactMouseEvent<HTMLSpanElement, MouseEvent>) => void>(
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) {
        e.currentTarget.closest<HTMLElement>("[data-tree-row]")?.focus();

        return;
      }

      if (entryDisabled || !file.path) return;
      setAnilistSearchQuery(parseMediaPath(file.path || file.name).searchTitle);
    },
    [entryDisabled, file],
  );
  const handleButtonClick = useCallback<
    (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (e) => {
      e.stopPropagation();

      if (file.path) openInAppPlayer(file.path);
    },
    [file, openInAppPlayer],
  );

  return (
    <div
      ref={rowRef}
      data-tree-row
      data-tree-path={file.path}
      data-tree-depth={item.depth}
      data-vim-target="file"
      role="treeitem"
      aria-label={file.name}
      tabIndex={-1}
      onClickCapture={fileSelection?.onClick}
      className={cn(
        "windows95-border hover:bg-surface bg-field focus-visible:outline-text absolute top-0 left-0 flex h-5 w-full items-center gap-1 px-1 focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted",
        busy && "opacity-50",
      )}
      style={{
        transform: `translateY(${start}px)`,
        paddingLeft: `${item.depth * 12 + 2}px`,
      }}
    >
      <FileMain
        treeRows={treeRows}
        anchorPath={anchorPath}
        file={file}
        fileSelection={fileSelection}
        fileMenuEntries={fileMenuEntries}
        entryDisabled={entryDisabled}
        openInAppPlayer={openInAppPlayer}
        handleClick={handleClick}
        parseTitles={parseTitles}
        t={t}
        queueStatus={queueStatus}
      />
      <FileActions
        queueStatus={queueStatus}
        disabled={disabled}
        file={file}
        entryDisabled={entryDisabled}
        handleButtonClick={handleButtonClick}
        builtinTitle={builtinTitle}
        t={t}
        externalTitle={externalTitle}
        searchTitle={searchTitle}
      />
    </div>
  );
}

export default memo(FolderFileRow);
