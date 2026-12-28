import type { MouseEvent as ReactMouseEvent } from "react";
import type { BaseUIEvent } from "@base-ui/react/types";
import { openPath } from "@tauri-apps/plugin-opener";
import { cn } from "cn";
import { FolderOpen, ListVideo, Monitor, Play, Search, Wand2 } from "lucide-react";
import { useCallback, memo, useRef, type ComponentProps } from "react";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { parseMediaPath } from "@hullperse/hp_utils/media/parse";

import ContextMenu from "@/components/shared/context.menu.component";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import TreeRowNumber from "@/components/shared/tree.number.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import { clickRowActionButton } from "@/lib/core/hotkeys/dispatch.hotkeys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { openFileInPlayer } from "@/lib/player/media.utils";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { setAnilistSearchQuery } from "@/store/search.store";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { PlayerTreeItem } from "@/types/player/player.tree";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import UpscalePlayer from "@/routes/components/player/upscale/modal.upscale";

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
}) {
  const { file } = item;
  const rowRef = useRef<HTMLDivElement>(null);
  const busy = queueStatus === "queued" || queueStatus === "processing";
  const entryDisabled = disabled || busy;
  const fileSelection =
    file.path && !busy ? selectRow({ path: file.path, name: file.name }) : undefined;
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
      <renderParts.part1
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
      <renderParts.part2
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

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  treeRows,
  anchorPath,
  file,
  fileSelection,
  fileMenuEntries,
  entryDisabled,
  openInAppPlayer,
  handleClick,
  parseTitles,
  t,
  queueStatus,
}: {
  treeRows: readonly import("@/types/core/tree.arrow").TreeRow[];
  anchorPath:
    | string
    | import("D:/Projects/dev/iluhaAnime/packages/hputils/src/types/core/signal").Readable<
        string | null
      >
    | null;
  file: { path: string; name: string; size: number };
  fileSelection:
    | {
        entries: import("@/types/ui/context.menu").ContextMenuEntry[];
        checked: boolean | undefined;
        handleToggle: () => void;
        onClick: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
      }
    | undefined;
  fileMenuEntries: import("@/types/ui/context.menu").ContextMenuEntry[];
  entryDisabled: boolean;
  openInAppPlayer: (path: string) => Promise<void>;
  handleClick: (e: React.MouseEvent<HTMLSpanElement, MouseEvent>) => void;
  parseTitles: boolean;
  t: ReturnType<typeof useI18n>["t"];
  queueStatus: string | undefined;
}) {
  return (
    <>
      <TreeRowNumber rows={treeRows} anchorPath={anchorPath} rowPath={file.path ?? ""} />
      {fileSelection?.checked !== undefined && (
        <Checkbox
          checked={fileSelection.checked}
          onChange={fileSelection.handleToggle}
          aria-label={file.name}
        />
      )}
      <ImageComponent src="/images/w2k_wmp_11.ico" alt="" className="size-4" />
      <ContextMenu entries={fileMenuEntries}>
        <Button
          variant="bare"
          size="none"
          type="button"
          title={file.name}
          className="windows95-text flex-1 truncate text-left select-none"
          data-tree-activate
          onContextMenuCapture={(e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            e.stopPropagation();

            if (entryDisabled || !file.path) return;
            ignore(openInAppPlayer(file.path));
          }}
          onClick={handleClick}
        >
          {parseTitles ? formatParsedTitle(file.path || file.name, t) : file.name}
        </Button>
      </ContextMenu>

      <span className="windows95-text text-hint">{formatBytes(file.size)}</span>

      {queueStatus === "queued" && <ListVideo className="text-hint size-3 shrink-0" />}
    </>
  );
}

function renderPart2({
  queueStatus,
  disabled,
  file,
  entryDisabled,
  handleButtonClick,
  builtinTitle,
  t,
  externalTitle,
  searchTitle,
}: {
  queueStatus: string | undefined;
  disabled: boolean;
  file: { path: string; name: string; size: number };
  entryDisabled: boolean;
  handleButtonClick: (
    e: import("../../../../../node_modules/@base-ui/react/types/index").BaseUIEvent<
      React.MouseEvent<HTMLButtonElement, MouseEvent>
    >,
  ) => void;
  builtinTitle: string;
  t: ReturnType<typeof useI18n>["t"];
  externalTitle: string;
  searchTitle: string;
}) {
  return (
    <>
      {queueStatus === "processing" && <SmallLoader size={3} className="text-highlight shrink-0" />}

      {!disabled && file.path && (
        <span data-file-action="upscale" className="contents">
          <UpscalePlayer filePath={file.path} />
        </span>
      )}
      <Button
        size="icon"
        className="h-4 w-4"
        disabled={entryDisabled}
        data-file-action="builtin"
        onClick={handleButtonClick}
        title={builtinTitle}
        aria-label={t("player.folder.open.iluha.player")}
      >
        <Play className="size-3" />
      </Button>
      <Button
        size="icon"
        className="h-4 w-4"
        disabled={entryDisabled}
        onClick={(e) => {
          e.stopPropagation();

          if (file.path) openFileInPlayer(file.path);
        }}
        hint={disabled ? t("player.folder.track.disabled") : externalTitle}
        data-file-action="external"
      >
        <Monitor className="size-3" />
      </Button>
      <Button
        size="icon"
        className="h-4 w-4"
        disabled={entryDisabled}
        onClick={(e) => {
          e.stopPropagation();
          setAnilistSearchQuery(parseMediaPath(file.path || file.name).searchTitle);
        }}
        title={searchTitle}
        aria-label={t("player.folder.search.anilist")}
        data-file-action="search"
      >
        <Search className="size-3" />
      </Button>
    </>
  );
}
