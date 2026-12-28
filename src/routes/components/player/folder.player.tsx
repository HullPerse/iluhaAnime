import type { TreeKeyAction } from "@/types/ui/folder.player";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronDown, ChevronRight, EyeOff, X } from "lucide-react";
import { memo, useRef, useMemo, useCallback, useLayoutEffect, type RefObject } from "react";

import ContextMenu from "@/components/shared/context.menu.component";
import TreeRowNumber from "@/components/shared/tree.number.component";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { FOLDER_LIST_MAX_HEIGHT, FOLDER_VIRTUALIZE_AFTER } from "@/config/system/folders.config";
import { useFolderTree } from "@/hooks/player/folder.tree.hook";
import { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { clickRowActionButton } from "@/lib/core/hotkeys/dispatch.hotkeys.utils";
import { mediaFileExtension } from "@hullperse/hp_utils/media/parse";
import { loadWatch, openPlayer } from "@/lib/player/playback.utils";
import { findFolderOfFile, folderFilePaths } from "@/lib/player/player.tree.utils";
import { resolveTreeArrow, treeRowIndex } from "@/lib/core/ui/tree.arrow.utils";
import { moveRingFocus } from "@/lib/ui/tree.focus.utils";
import { findRow, rowElement, runRowAction } from "@/lib/ui/tree.row.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { settingsAtoms } from "@/store/settings.store";
import { upscaleItems } from "@/store/upscale.store";
import { setVimCount } from "@/store/vim.store";
import type { FolderNode } from "@/types/torrent/torrent";

import { createSimpleCell } from "@hullperse/hp_utils/shared";
import { folderMenuEntries } from "@/lib/player/folder.menu.utils";
import FolderBranch from "@/routes/components/player/folder/branch.folder";
import FolderFileRow from "@/routes/components/player/folder/file.folder";
import FileSelection from "@/routes/components/player/file.selection.player";

const ROW_HEIGHT = 20;

const TREE_KEYBINDS: ResolvedHotkeyDef<TreeKeyAction>[] = [
  { id: "treeCollapse", chord: "ArrowLeft", repeat: "hold", keybindId: "tree.collapse" },
  { id: "treeExpand", chord: "ArrowRight", repeat: "hold", keybindId: "tree.expand" },
  { id: "treeUp", chord: "ArrowUp", repeat: "hold", keybindId: "tree.move.up" },
  { id: "treeDown", chord: "ArrowDown", repeat: "hold", keybindId: "tree.move.down" },
  { id: "treeUp", chord: "KeyK", repeat: "hold", keybindId: "tree.move.up" },
  { id: "treeDown", chord: "KeyJ", repeat: "hold", keybindId: "tree.move.down" },
  { id: "treeActivate", chord: "Enter", repeat: "once", keybindId: "tree.activate" },
  { id: "rowExternal", chord: "KeyO", repeat: "once", keybindId: "tree.external" },
  { id: "rowBuiltin", chord: "KeyP", repeat: "once", keybindId: "tree.builtin" },
  { id: "rowSearch", chord: "KeyS", repeat: "once", keybindId: "tree.search" },
  { id: "rowUpscale", chord: "KeyE", repeat: "once", keybindId: "tree.upscale" },
  { id: "rowReveal", chord: "KeyR", repeat: "once", keybindId: "tree.reveal" },
];

const FILE_ACTION_BY_KEY: Partial<
  Record<TreeKeyAction, "external" | "builtin" | "search" | "upscale" | "reveal">
> = {
  rowExternal: "external",
  rowBuiltin: "builtin",
  rowSearch: "search",
  rowUpscale: "upscale",
  rowReveal: "reveal",
};

function FolderView({
  node,
  depth,
  searchQuery,
  onRemove,
  onGenerate,
  onHide,
  isGenerating,
  disabledExtensions,
  hideRoot,
  contentSized,
  listMaxHeight,
  listMinHeight,
  scrollRef,
}: {
  node: FolderNode;
  depth: number;
  searchQuery: string;
  onRemove?: (path: string) => void;
  onGenerate?: (path: string, name: string) => void;
  onHide?: (path: string) => void;
  isGenerating?: boolean;
  disabledExtensions?: Set<string>;
  hideRoot?: boolean;
  contentSized?: boolean;
  listMaxHeight?: number;
  listMinHeight?: number;
  scrollRef?: RefObject<HTMLDivElement | null>;
}) {
  const {
    audioExtensions,
    subtitleExtensions,
    parseTitles,
    t,
    selection,
    builtinTitle,
    externalTitle,
    searchTitle,
    queueMap,
    open,
    toggle,
    flatItems,
    treeRows,
    focusAnchor,
    scrollElementRef,
    treeRef,
    pendingFocus,
    openInAppPlayer,
    virtualizer,
    focusRow,
  } = useLogicPart1({ node, searchQuery, disabledExtensions, depth, hideRoot, scrollRef });

  useLayoutEffect(() => {
    const path = pendingFocus.current;

    if (!path) return;

    const root = treeRef.current;
    const active = document.activeElement;
    const activeRow = rowElement(active);
    const activeRoot = activeRow?.dataset.treePath === node.path && activeRow.contains(root);

    const condition = active && active !== document.body && !activeRoot && !root?.contains(active);

    if (condition) {
      pendingFocus.current = null;

      return;
    }

    const element = findRow(root, path);

    if (!element) return;

    pendingFocus.current = null;
    element.focus({ preventScroll: true });
  });

  useResolvedHotkeys<TreeKeyAction>(TREE_KEYBINDS, {
    ignore: (event) => {
      const row = rowElement(event.target);

      if (!row) return event.target !== document.body || pendingFocus.current === null;

      if (row.dataset.treePath !== node.path && !treeRef.current?.contains(row)) return true;

      return Boolean(row.closest("[data-hotkeys-disabled]"));
    },
    onAction: (action, event) => {
      const row = rowElement(event.target);
      const path = row?.dataset.treePath ?? pendingFocus.current;

      if (!path) return;

      if (action === "treeUp" || action === "treeDown") {
        moveRingFocus(
          treeRows,
          focusRow,
          node.path,
          pendingFocus.current ?? path,
          action === "treeUp" ? -1 : 1,
        );

        return;
      }

      if (!row) return;

      if (action === "treeActivate") {
        setVimCount("");
        clickRowActionButton(row, "external");

        return;
      }

      const fileAction = FILE_ACTION_BY_KEY[action];

      if (fileAction !== undefined) {
        setVimCount("");

        if (row.dataset.vimTarget !== "file") return;
        runRowAction(row, fileAction);

        return;
      }

      const result = resolveTreeArrow(treeRows, path, action === "treeCollapse" ? "left" : "right");

      if (!result) return;

      if (result.kind === "focus") {
        focusRow(result.path);

        return;
      }

      pendingFocus.current = result.path;
      toggle(result.path);
    },
  });

  const isDisabled = (name: string) => {
    const ext = mediaFileExtension(name);

    if (!ext) return false;

    return (
      disabledExtensions?.has(ext) === true ||
      audioExtensions.includes(ext) ||
      subtitleExtensions.includes(ext)
    );
  };

  const countAll = node.files.length + node.children.reduce((s, c) => s + c.files.length, 0);
  const hideTitle = t("player.visibility.hide");

  if (flatItems.length === 0) return null;

  const showHeader = !hideRoot || depth > 0;

  return (
    <div
      ref={treeRef}
      className="flex w-full flex-col"
      onFocus={(event) => {
        const row = rowElement(event.target);
        const path = row?.dataset.treePath;

        if (path) {
          pendingFocus.current = null;
          focusAnchor.set(path);
        }
      }}
    >
      <renderParts.part1
        showHeader={showHeader}
        depth={depth}
        node={node}
        open={open}
        toggle={toggle}
        treeRows={treeRows}
        focusAnchor={focusAnchor}
        onHide={onHide}
        t={t}
        countAll={countAll}
        onGenerate={onGenerate}
        isGenerating={isGenerating}
        onRemove={onRemove}
        selection={selection}
      />
      <renderParts.part2
        open={open}
        node={node}
        depth={depth}
        scrollElementRef={scrollElementRef}
        contentSized={contentSized}
        listMaxHeight={listMaxHeight}
        flatItems={flatItems}
        listMinHeight={listMinHeight}
        virtualizer={virtualizer}
        treeRows={treeRows}
        focusAnchor={focusAnchor}
        toggle={toggle}
        onHide={onHide}
        hideTitle={hideTitle}
        isDisabled={isDisabled}
        queueMap={queueMap}
        parseTitles={parseTitles}
        t={t}
        builtinTitle={builtinTitle}
        externalTitle={externalTitle}
        searchTitle={searchTitle}
        selection={selection}
        openInAppPlayer={openInAppPlayer}
      />
    </div>
  );
}

export default memo(FolderView);

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  showHeader,
  depth,
  node,
  open,
  toggle,
  treeRows,
  focusAnchor,
  onHide,
  t,
  countAll,
  onGenerate,
  isGenerating,
  onRemove,
  selection,
}: {
  showHeader: boolean;
  depth: number;
  node: import("@/types/torrent/torrent").FolderNode;
  open: Set<string>;
  toggle: (path: string) => void;
  treeRows: import("@/types/core/tree.arrow").TreeRow[];
  focusAnchor: import("D:/Projects/dev/iluhaAnime/packages/hputils/src/types/core/signal").Cell<
    string | null
  >;
  onHide: ((path: string) => void) | undefined;
  t: ReturnType<typeof useI18n>["t"];
  countAll: number;
  onGenerate: ((path: string, name: string) => void) | undefined;
  isGenerating: boolean | undefined;
  onRemove: ((path: string) => void) | undefined;
  selection: {
    row: (file: import("@/types/player/file.selection").Target | null) =>
      | {
          entries: import("@/types/ui/context.menu").ContextMenuEntry[];
          checked: boolean | undefined;
          handleToggle: () => void;
          onClick: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
        }
      | undefined;
    requestOne: (file: import("@/types/player/file.selection").Target) => void;
    count: number;
    busy: boolean;
    confirm: import("@/types/player/file.selection").Target[] | null;
    handleRequest: () => void;
    handleClear: () => void;
    handleCancel: () => void;
    handleSubmit: () => void;
  };
}) {
  return (
    <>
      {showHeader && (
        <div
          className="windows95-text flex w-full items-center gap-1 px-0.5 py-0.5"
          style={{
            paddingLeft: `${depth * 12 + 2}px`,
          }}
        >
          <ContextMenu entries={folderMenuEntries(node.path)}>
            <Button
              variant="bare"
              size="none"
              data-tree-row
              data-tree-path={node.path}
              data-tree-depth={depth}
              aria-expanded={open.has(node.path)}
              aria-label={node.name}
              className="windows95-text hover:bg-surface focus-visible:outline-text flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
              onClick={() => toggle(node.path)}
              data-tree-activate
            >
              {open.has(node.path) ? (
                <ChevronDown className="size-3 shrink-0" />
              ) : (
                <ChevronRight className="size-3 shrink-0" />
              )}
              <TreeRowNumber rows={treeRows} anchorPath={focusAnchor} rowPath={node.path} />
              <ImageComponent
                src="/images/w2k_folder_closed.ico"
                alt=""
                className="size-4 shrink-0"
              />
              <span className="truncate select-none" title={node.name}>
                {node.name}
              </span>
            </Button>
          </ContextMenu>
          {onHide && (
            <Button
              size="icon"
              className="h-5 w-5 shrink-0"
              hint={t("player.visibility.hide")}
              onClick={(e) => {
                e.stopPropagation();
                onHide(node.path);
              }}
            >
              <EyeOff className="size-3" />
            </Button>
          )}
          {depth === 0 && (
            <>
              <span className="text-hint text-xs whitespace-nowrap select-none">
                {t("player.folder.file.count", { count: countAll })}
              </span>
              {onGenerate && (
                <Button
                  size="icon"
                  className="h-5 w-5"
                  hint={t("player.folder.generate.preview")}
                  disabled={isGenerating}
                  onClick={(e) => {
                    e.stopPropagation();
                    onGenerate(node.path, node.name);
                  }}
                >
                  <ImageComponent
                    src="/images/w2k_bitmap_image.ico"
                    alt=""
                    className="size-4 bg-transparent"
                  />
                </Button>
              )}
              {onRemove && (
                <Button
                  size="icon"
                  className="h-5 w-5"
                  hint={t("common.delete")}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(node.path);
                  }}
                >
                  <X />
                </Button>
              )}
            </>
          )}
        </div>
      )}

      <FileSelection selection={selection} />
    </>
  );
}

function renderPart2({
  open,
  node,
  depth,
  scrollElementRef,
  contentSized,
  listMaxHeight,
  flatItems,
  listMinHeight,
  virtualizer,
  treeRows,
  focusAnchor,
  toggle,
  onHide,
  hideTitle,
  isDisabled,
  queueMap,
  parseTitles,
  t,
  builtinTitle,
  externalTitle,
  searchTitle,
  selection,
  openInAppPlayer,
}: {
  open: Set<string>;
  node: import("@/types/torrent/torrent").FolderNode;
  depth: number;
  scrollElementRef: React.RefObject<HTMLDivElement | null>;
  contentSized: boolean | undefined;
  listMaxHeight: number | undefined;
  flatItems: import("@/types/player/player.tree").PlayerTreeItem[];
  listMinHeight: number | undefined;
  virtualizer: import("../../../../node_modules/@tanstack/react-virtual/dist/esm/index").ReactVirtualizer<
    HTMLDivElement,
    Element,
    import("../../../../node_modules/@tanstack/virtual-core/dist/esm/index").Key
  >;
  treeRows: import("@/types/core/tree.arrow").TreeRow[];
  focusAnchor: import("D:/Projects/dev/iluhaAnime/packages/hputils/src/types/core/signal").Cell<
    string | null
  >;
  toggle: (path: string) => void;
  onHide: ((path: string) => void) | undefined;
  hideTitle: string;
  isDisabled: (name: string) => boolean;
  queueMap: Map<string, string>;
  parseTitles: boolean;
  t: ReturnType<typeof useI18n>["t"];
  builtinTitle: string;
  externalTitle: string;
  searchTitle: string;
  selection: {
    row: (file: import("@/types/player/file.selection").Target | null) =>
      | {
          entries: import("@/types/ui/context.menu").ContextMenuEntry[];
          checked: boolean | undefined;
          handleToggle: () => void;
          onClick: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
        }
      | undefined;
    requestOne: (file: import("@/types/player/file.selection").Target) => void;
    count: number;
    busy: boolean;
    confirm: import("@/types/player/file.selection").Target[] | null;
    handleRequest: () => void;
    handleClear: () => void;
    handleCancel: () => void;
    handleSubmit: () => void;
  };
  openInAppPlayer: (path: string) => Promise<void>;
}) {
  return (
    (open.has(node.path) || depth === 0) && (
      <div
        ref={scrollElementRef}
        data-no-wheel
        data-virtual-list
        data-tree-root
        className="overflow-y-auto scroll-auto"
        style={{
          maxHeight: contentSized
            ? listMaxHeight
            : (listMaxHeight ??
              (flatItems.length > FOLDER_VIRTUALIZE_AFTER ? FOLDER_LIST_MAX_HEIGHT : undefined)),
          minHeight: listMinHeight,
        }}
      >
        <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((vItem) => {
            const item = flatItems[vItem.index];

            if (!item) return null;

            if (item.kind === "folder") {
              return (
                <FolderBranch
                  key={item.node.path}
                  item={item}
                  start={vItem.start}
                  treeRows={treeRows}
                  anchorPath={focusAnchor}
                  isFolderOpen={open.has(item.node.path)}
                  toggle={toggle}
                  onHide={onHide}
                  hideTitle={hideTitle}
                  rowHeight={ROW_HEIGHT}
                />
              );
            }

            return (
              <FolderFileRow
                key={item.file.path}
                item={item}
                start={vItem.start}
                treeRows={treeRows}
                anchorPath={focusAnchor}
                disabled={isDisabled(item.file.name)}
                queueStatus={item.file.path ? queueMap.get(item.file.path) : undefined}
                parseTitles={parseTitles}
                t={t}
                builtinTitle={builtinTitle}
                externalTitle={externalTitle}
                searchTitle={searchTitle}
                selectRow={selection.row}
                openInAppPlayer={openInAppPlayer}
              />
            );
          })}
        </div>
      </div>
    )
  );
}

function useLogicPart1({
  node,
  searchQuery,
  disabledExtensions,
  depth,
  hideRoot,
  scrollRef,
}: {
  node: import("@/types/torrent/torrent").FolderNode;
  searchQuery: string;
  disabledExtensions: Set<string> | undefined;
  depth: number;
  hideRoot: boolean | undefined;
  scrollRef: React.RefObject<HTMLDivElement | null> | undefined;
}) {
  const showTrackFiles = useCell(settingsAtoms.showTrackFiles);
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);
  const parseTitles = useCell(settingsAtoms.parseTitlesPlayer);
  const { t } = useI18n();
  const selection = usePlayerFileSelect({ folder: node.path });
  const builtinTitle = useKeybindTitle(t("player.folder.open.iluha.player"), "tree.builtin");
  const externalTitle = useKeybindTitle(t("player.folder.open.media.player"), "tree.external");
  const searchTitle = useKeybindTitle(t("player.folder.search.anilist"), "tree.search");

  const items = useCell(upscaleItems);

  const queueMap = useMemo<Map<string, string>>(() => {
    const m = new Map<string, string>();

    for (const item of items) {
      m.set(item.filePath, item.status);
    }

    return m;
  }, [items]);

  const trackExts = useMemo<Set<string> | undefined>(
    () =>
      showTrackFiles === "hide" || showTrackFiles === "torrent"
        ? new Set([...audioExtensions, ...subtitleExtensions])
        : undefined,
    [showTrackFiles, audioExtensions, subtitleExtensions],
  );

  const { open, toggle, flatItems, treeRows } = useFolderTree({
    node,
    searchQuery,
    disabledExtensions,
    depth,
    hideRoot,
    trackExts,
  });
  const focusAnchor = useMemo<import("@hullperse/hp_utils/types").Cell<string | null>>(
    () => createSimpleCell<string | null>(null),
    [],
  );
  const localScrollRef = useRef<HTMLDivElement>(null);
  const scrollElementRef = scrollRef ?? localScrollRef;
  const treeRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);

  const openInAppPlayer = useCallback<(path: string) => Promise<void>>(
    async (path: string) => {
      const stored = await withFallback(loadWatch(path), null);
      const folder = findFolderOfFile(node, path);
      const paths = folder ? folderFilePaths(folder) : [];
      const index = paths.indexOf(path);
      const resume = stored && stored.position > 0 ? stored.position : undefined;
      await openPlayer(
        paths.length > 0 ? paths : [path],
        resume,
        Math.max(index, 0),
        folder ? { kind: "folder", root: folder.path, anchor: path } : undefined,
        stored,
      ).catch((error: unknown) => {
        showError(t("player.folder.open.failed.player"), formatErrorDetail(error));
      });
    },
    [node, t],
  );

  const virtualizer = useVirtualizer({
    count: flatItems.length,
    getScrollElement: () => scrollElementRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  const focusRow = (path: string) => {
    const element = findRow(treeRef.current, path);
    const scroll = scrollElementRef.current;

    if (element && (!scroll || !scroll.contains(element))) {
      pendingFocus.current = null;
      element.focus();

      return;
    }

    const rowIndex = treeRowIndex(treeRows, path);

    if (rowIndex === undefined) return;

    const index = rowIndex - (treeRows.length - flatItems.length);

    if (index < 0) return;

    const top = index * ROW_HEIGHT;
    const viewportTop = scroll?.scrollTop ?? 0;
    const height = virtualizer.scrollRect?.height ?? scroll?.clientHeight ?? 0;
    const outsideViewport = top < viewportTop || top + ROW_HEIGHT > viewportTop + height;

    if (element) {
      pendingFocus.current = null;
      element.focus({ preventScroll: true });
    } else {
      pendingFocus.current = path;
    }

    if (!element || outsideViewport) virtualizer.scrollToIndex(index);
  };

  return {
    audioExtensions,
    subtitleExtensions,
    parseTitles,
    t,
    selection,
    builtinTitle,
    externalTitle,
    searchTitle,
    queueMap,
    open,
    toggle,
    flatItems,
    treeRows,
    focusAnchor,
    scrollElementRef,
    treeRef,
    pendingFocus,
    openInAppPlayer,
    virtualizer,
    focusRow,
  };
}
