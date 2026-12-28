import { useDraggable } from "@dnd-kit/core";
import { openPath } from "@tauri-apps/plugin-opener";
import { EyeOff, FolderOpen, X } from "lucide-react";
import { memo, useCallback, useMemo, useRef } from "react";

import ContextMenu from "@/components/shared/context.menu.component";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { FOLDER_MIN_HEIGHT, FOLDER_RESIZE_STEP } from "@/config/system/folders.config";
import { useBottomResize, resolveResizeMult } from "@/hooks/folder.resize.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useRecordValue } from "@/hooks/settings.record.hook";
import { useKeybindChord } from "@/hooks/keybind.title.hook";
import { maxFolderHeight } from "@/lib/ui/folder.utils";
import { summarizeTree } from "@/lib/player/player.tree.utils";
import { normalizePlayerPath } from "@/lib/core/ui/visibility.utils";
import { playerVisibility } from "@/lib/player/player.visibility.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { ignore } from "@/lib/core/shared/promise.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import { setVimCount, vimAtoms } from "@/store/vim.store";
import type { FolderNode } from "@/types/torrent/torrent";

import FolderView from "@/routes/components/player/folder.player";
import SavedFolderDrop from "@/routes/components/player/draggable/saved.folder.drop.draggable";

function DraggableFolderView({
  tree,
  onRemove,
  onHide,
  canDropTorrent = false,
}: {
  tree: FolderNode;
  onRemove: (path: string) => void;
  onHide?: (path: string) => void;
  canDropTorrent?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `folder-${tree.path}`,
    data: { type: "folder", name: tree.name, folderPath: tree.path },
  });

  const summary = useMemo<{ count: number; bytes: number }>(() => summarizeTree(tree), [tree]);
  const folderMenuEntries: ContextMenuEntry[] = [
    {
      kind: "item",
      id: "open-folder",
      label: "player.files.open.folder",
      icon: FolderOpen,
      onSelect: () => {
        ignore(openPath(tree.path));
      },
    },
  ];
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const disabledExtensions = useMemo<Set<string>>(
    () => new Set(audioExtensions),
    [audioExtensions],
  );
  const { t } = useI18n();

  const savedHeight = useRecordValue(
    settingsAtoms.playerFolderHeights,
    normalizePlayerPath(tree.path),
  );
  const saveHeight = useCallback<(path: string) => (height: number) => void>(
    (path: string) => (height: number) => playerVisibility.setPlayerFolderHeight(path, height),
    [],
  );
  const onResizeEnd = useMemo<(height: number) => void>(
    () => saveHeight(tree.path),
    [saveHeight, tree.path],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const getRenderedListHeight = useCallback<() => number | undefined>(
    () => scrollRef.current?.clientHeight,
    [],
  );

  const viewportMax = maxFolderHeight();
  const appliedSavedHeight =
    savedHeight !== undefined ? Math.min(savedHeight, viewportMax) : undefined;

  const { dragging, previewHeight, beginDrag, adjust } = useBottomResize({
    height: appliedSavedHeight,
    minHeight: FOLDER_MIN_HEIGHT,
    maxHeight: viewportMax,
    getStartHeight: getRenderedListHeight,
    onResizeEnd,
  });

  const preview = dragging && previewHeight !== null ? previewHeight : undefined;
  const listMaxHeight = preview ?? appliedSavedHeight;
  const listMinHeight = preview ?? appliedSavedHeight;
  const shrinkChord = useKeybindChord("folder.shrink");
  const growChord = useKeybindChord("folder.grow");
  const resizeLabel = t("player.folder.resize");
  const resizeTitle =
    shrinkChord && growChord ? `[${shrinkChord} / ${growChord}]: ${resizeLabel}` : resizeLabel;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const setRootRef = useCallback<(element: HTMLDivElement | null) => void>(
    (element: HTMLDivElement | null) => {
      setNodeRef(element);
      rootRef.current = element;
    },
    [setNodeRef],
  );

  useResolvedHotkeys<"folder-shrink" | "folder-grow">(
    [
      { id: "folder-shrink", chord: "BracketLeft", repeat: "hold", keybindId: "folder.shrink" },
      { id: "folder-grow", chord: "BracketRight", repeat: "hold", keybindId: "folder.grow" },
    ],
    {
      ignore: (event) => {
        const target = event.target instanceof HTMLElement ? event.target : null;

        return !target || !rootRef.current?.contains(target);
      },
      onAction: (id) => {
        const count = vimAtoms.count.get();
        setVimCount("");
        const direction = id === "folder-grow" ? 1 : -1;
        adjust(direction * FOLDER_RESIZE_STEP * resolveResizeMult(count));
      },
    },
  );

  return (
    <div
      ref={setRootRef}
      data-tree-row
      data-tree-path={tree.path}
      tabIndex={-1}
      className={`windows95-active-border bg-primary flex flex-col${
        dragging ? " pointer-events-none" : ""
      }`}
      style={{
        opacity: isDragging ? 0.4 : undefined,
        transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined,
      }}
    >
      <renderParts.part1
        canDropTorrent={canDropTorrent}
        tree={tree}
        listeners={listeners}
        attributes={attributes}
        folderMenuEntries={folderMenuEntries}
        t={t}
        summary={summary}
        onHide={onHide}
        onRemove={onRemove}
        disabledExtensions={disabledExtensions}
        listMaxHeight={listMaxHeight}
        listMinHeight={listMinHeight}
        scrollRef={scrollRef}
      />
      <renderParts.part2
        t={t}
        resizeTitle={resizeTitle}
        listMaxHeight={listMaxHeight}
        beginDrag={beginDrag}
        adjust={adjust}
      />
    </div>
  );
}

export const DraggableFolder = memo(DraggableFolderView);

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  canDropTorrent,
  tree,
  listeners,
  attributes,
  folderMenuEntries,
  t,
  summary,
  onHide,
  onRemove,
  disabledExtensions,
  listMaxHeight,
  listMinHeight,
  scrollRef,
}: {
  canDropTorrent: boolean;
  tree: import("@/types/torrent/torrent").FolderNode;
  listeners:
    | import("../../../../../node_modules/@dnd-kit/core/dist/hooks/utilities/useSyntheticListeners").SyntheticListenerMap
    | undefined;
  attributes: import("../../../../../node_modules/@dnd-kit/core/dist/hooks/useDraggable").DraggableAttributes;
  folderMenuEntries: import("@/types/ui/context.menu").ContextMenuEntry[];
  t: ReturnType<typeof useI18n>["t"];
  summary: { count: number; bytes: number };
  onHide: ((path: string) => void) | undefined;
  onRemove: (path: string) => void;
  disabledExtensions: Set<string>;
  listMaxHeight: number | undefined;
  listMinHeight: number | undefined;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <>
      <SavedFolderDrop
        path={canDropTorrent ? tree.path : undefined}
        {...listeners}
        {...attributes}
        className="windows95-text hover:bg-surface flex w-full cursor-grab items-center gap-1 px-0.5 py-0.5 text-left select-none active:cursor-grabbing"
      >
        <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4 shrink-0" />
        <ContextMenu entries={folderMenuEntries}>
          <span className="flex-1 truncate select-none" title={tree.name}>
            {tree.name}
          </span>
        </ContextMenu>
        <span className="text-hint text-xs whitespace-nowrap select-none">
          {t("player.folder.file.count", { count: summary.count })}, {formatBytes(summary.bytes)}
        </span>
        {onHide && (
          <Button
            size="icon"
            className="h-5 w-5"
            hint={t("player.visibility.hide")}
            onClick={(e) => {
              e.stopPropagation();
              onHide(tree.path);
            }}
          >
            <EyeOff className="size-3" />
          </Button>
        )}
        {onRemove && (
          <Button
            size="icon"
            className="h-5 w-5"
            hint={t("common.delete")}
            onClick={(e) => {
              e.stopPropagation();
              onRemove(tree.path);
            }}
          >
            <X />
          </Button>
        )}
      </SavedFolderDrop>
      <FolderView
        node={tree}
        depth={0}
        searchQuery=""
        onRemove={onRemove}
        onHide={onHide}
        disabledExtensions={disabledExtensions}
        hideRoot
        contentSized
        listMaxHeight={listMaxHeight}
        listMinHeight={listMinHeight}
        scrollRef={scrollRef}
      />
    </>
  );
}

function renderPart2({
  t,
  resizeTitle,
  listMaxHeight,
  beginDrag,
  adjust,
}: {
  t: ReturnType<typeof useI18n>["t"];
  resizeTitle: string;
  listMaxHeight: number | undefined;
  beginDrag: (event: { clientY: number; preventDefault: () => void }) => void;
  adjust: (delta: number) => void;
}) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t("player.folder.resize")}
      title={resizeTitle}
      data-vim-target="resize"
      aria-valuenow={listMaxHeight ? Math.round(listMaxHeight) : undefined}
      tabIndex={-1}
      className="bg-surface hover:bg-highlight focus-visible:outline-text pointer-events-auto h-1.5 shrink-0 cursor-s-resize touch-none select-none focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
      onMouseDown={beginDrag}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();

          const direction = e.key === "ArrowUp" ? -1 : 1;
          adjust(direction * FOLDER_RESIZE_STEP);
        }
      }}
    />
  );
}
