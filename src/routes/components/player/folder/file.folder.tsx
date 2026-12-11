import { openPath } from "@tauri-apps/plugin-opener";
import { cn } from "cn";
import { FolderOpen, ListVideo, Monitor, Play, Search, Wand2 } from "lucide-react";
import { memo, useRef, type ComponentProps } from "react";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { parseMediaPath } from "@hullperse/hp_utils/media/parse";

import ContextMenu from "@/components/shared/contextMenu.component";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import TreeRowNumber from "@/components/shared/treeNumber.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { usePlayerFileSelection } from "@/hooks/player/fileSelection.hook";
import { clickRowActionButton } from "@/lib/core/hotkeys/dispatchHotkeys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { openFileInPlayer } from "@/lib/player/media.utils";
import { formatParsedTitle } from "@/lib/player/playerTitle.utils";
import { setAnilistSearchQuery } from "@/store/search.store";
import type { TreeRow } from "@/types/core/treeArrow";
import type { PlayerTreeItem } from "@/types/player/playerTree";
import type { ContextMenuEntry } from "@/types/ui/contextMenu";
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
  selectRow: ReturnType<typeof usePlayerFileSelection>["row"];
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

  return (
    <div
      ref={rowRef}
      data-tree-row
      data-tree-path={file.path}
      data-tree-depth={item.depth}
      data-vim-target="file"
      tabIndex={-1}
      onClickCapture={fileSelection?.onClick}
      className={cn(
        "windows95-border hover:bg-surface bg-field focus-visible:outline-text absolute top-0 left-0 flex h-5 w-full items-center gap-1 px-1 focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted",
        busy && "opacity-50"
      )}
      style={{
        transform: `translateY(${start}px)`,
        paddingLeft: `${item.depth * 12 + 2}px`,
      }}
    >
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
        <span
          title={file.name}
          className="windows95-text flex-1 truncate select-none"
          data-tree-activate
          onContextMenuCapture={(e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            e.stopPropagation();

            if (entryDisabled || !file.path) return;
            ignore(openInAppPlayer(file.path));
          }}
          onClick={(e) => {
            if (!(e.ctrlKey || e.metaKey)) {
              e.currentTarget.closest<HTMLElement>("[data-tree-row]")?.focus();

              return;
            }

            if (entryDisabled || !file.path) return;
            setAnilistSearchQuery(parseMediaPath(file.path || file.name).searchTitle);
          }}
        >
          {parseTitles ? formatParsedTitle(file.path || file.name, t) : file.name}
        </span>
      </ContextMenu>

      <span className="windows95-text text-hint">{formatBytes(file.size)}</span>

      {queueStatus === "queued" && <ListVideo className="text-hint size-3 shrink-0" />}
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
        onClick={(e) => {
          e.stopPropagation();

          if (file.path) openInAppPlayer(file.path);
        }}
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
    </div>
  );
}

export default memo(FolderFileRow);
