import { ChevronDown, ChevronRight, EyeOff } from "lucide-react";
import { memo, type ComponentProps } from "react";

import ContextMenu from "@/components/shared/context.menu.component";
import TreeRowNumber from "@/components/shared/tree.number.component";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { folderMenuEntries } from "@/lib/player/folder.menu.utils";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { PlayerTreeItem } from "@/types/player/player.tree";

function FolderBranch({
  item,
  start,
  treeRows,
  anchorPath,
  isFolderOpen,
  toggle,
  onHide,
  hideTitle,
  rowHeight,
}: {
  item: Extract<PlayerTreeItem, { kind: "folder" }>;
  start: number;
  treeRows: readonly TreeRow[];
  anchorPath: ComponentProps<typeof TreeRowNumber>["anchorPath"];
  isFolderOpen: boolean;
  toggle: (path: string) => void;
  onHide?: (path: string) => void;
  hideTitle: string;
  rowHeight: number;
}) {
  return (
    <div
      className="windows95-text absolute top-0 left-0 flex w-full items-center gap-1 px-0.5 py-0.5"
      style={{
        height: rowHeight,
        transform: `translateY(${start}px)`,
        paddingLeft: `${item.depth * 12 + 2}px`,
      }}
    >
      <ContextMenu entries={folderMenuEntries(item.node.path)}>
        <Button
          variant="bare"
          size="none"
          data-tree-row
          data-tree-path={item.node.path}
          data-tree-depth={item.depth}
          aria-expanded={isFolderOpen}
          aria-label={item.node.name}
          className="windows95-text hover:bg-surface focus-visible:outline-text flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
          onClick={() => toggle(item.node.path)}
          data-tree-activate
        >
          {isFolderOpen ? (
            <ChevronDown className="size-3 shrink-0" />
          ) : (
            <ChevronRight className="size-3 shrink-0" />
          )}
          <TreeRowNumber rows={treeRows} anchorPath={anchorPath} rowPath={item.node.path} />
          <ImageComponent
            src="/images/w2k_folder_closed.ico"
            alt=""
            className="size-4 shrink-0 bg-transparent"
          />
          <span className="truncate select-none" title={item.node.name}>
            {item.node.name}
          </span>
        </Button>
      </ContextMenu>
      {onHide && (
        <Button
          size="icon"
          className="h-4 w-4 shrink-0"
          hint={hideTitle}
          onClick={(e) => {
            e.stopPropagation();
            onHide(item.node.path);
          }}
        >
          <EyeOff className="size-3" />
        </Button>
      )}
    </div>
  );
}

export default memo(FolderBranch);
