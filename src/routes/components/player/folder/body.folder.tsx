import type { Key, ReactVirtualizer } from "@tanstack/react-virtual";
import type { Cell } from "@hullperse/hp_utils/types";
import {
  FOLDER_LIST_MAX_HEIGHT,
  FOLDER_ROW_HEIGHT,
  FOLDER_VIRTUALIZE_AFTER,
} from "@/config/system/folders.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { FolderNode } from "@/types/torrent/torrent";
import FolderBranch from "@/routes/components/player/folder/branch.folder";
import FolderFileRow from "@/routes/components/player/folder/file.folder";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { Target } from "@/types/player/file.selection";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import type { PlayerTreeItem } from "@/types/player/player.tree";

function FolderBody({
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
  openNativePreview,
}: {
  open: Set<string>;
  node: FolderNode;
  depth: number;
  scrollElementRef: React.RefObject<HTMLDivElement | null>;
  contentSized: boolean | undefined;
  listMaxHeight: number | undefined;
  flatItems: PlayerTreeItem[];
  listMinHeight: number | undefined;
  virtualizer: ReactVirtualizer<HTMLDivElement, Element, Key>;
  treeRows: TreeRow[];
  focusAnchor: Cell<string | null>;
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
    row: (file: Target | null) =>
      | {
          entries: ContextMenuEntry[];
          checked: boolean | undefined;
          handleToggle: () => void;
          onClick: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
        }
      | undefined;
    requestOne: (file: Target) => void;
    count: number;
    busy: boolean;
    confirm: Target[] | null;
    handleRequest: () => void;
    handleClear: () => void;
    handleCancel: () => void;
    handleSubmit: () => void;
  };
  openInAppPlayer: (path: string) => Promise<void>;
  openNativePreview: (path: string) => Promise<void>;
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
                  rowHeight={FOLDER_ROW_HEIGHT}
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
                openNativePreview={openNativePreview}
              />
            );
          })}
        </div>
      </div>
    )
  );
}

export default FolderBody;
