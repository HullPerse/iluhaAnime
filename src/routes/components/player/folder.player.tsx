import { memo, type RefObject } from "react";
import { useFolderFocus } from "@/hooks/player/folder/focus.hook";
import { mediaFileExtension } from "@hullperse/hp_utils/media/parse";
import { rowElement } from "@/lib/ui/tree.row.utils";
import type { FolderNode } from "@/types/torrent/torrent";
import { useFolderView } from "@/hooks/player/folder/view.hook";
import FolderHeader from "@/routes/components/player/folder/header.folder";
import FolderBody from "@/routes/components/player/folder/body.folder";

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
    openNativePreview,
    virtualizer,
    focusRow,
  } = useFolderView({ node, searchQuery, disabledExtensions, depth, hideRoot, scrollRef });

  useFolderFocus({ node, treeRows, focusRow, pendingFocus, treeRef, toggle });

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
      <FolderHeader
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
      <FolderBody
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
        openNativePreview={openNativePreview}
      />
    </div>
  );
}

export default memo(FolderView);
