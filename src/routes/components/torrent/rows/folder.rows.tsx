import { ChevronDown, ChevronRight } from "lucide-react";

import TreeRowNumber from "@/components/shared/tree.number.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { TreeRow } from "@/types/core/tree.arrow";
import { collectFileIndices } from "@/lib/torrent/torrent.tree.utils";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import type { TorrentFileInfo, TorrentTreeNode } from "@/types/torrent/torrent";

export function FolderRow({
  node,
  depth,
  virtualStart,
  files,
  isOpen,
  type,
  treePath,
  rows,
  anchorPath,
  onToggleFolder,
  onToggleSelection,
}: {
  node: TorrentTreeNode;
  depth: number;
  virtualStart: number;
  files: TorrentFileInfo[];
  isOpen: boolean;
  type: "torrent" | "player";
  treePath: string;
  rows?: readonly TreeRow[];
  anchorPath?: string | null;
  onToggleFolder: () => void;
  onToggleSelection?: (indices: number[], target: boolean) => void;
}) {
  const { t } = useI18n();
  const folderIndices = collectFileIndices(node);
  const folderFiles = folderIndices
    .map((i) => files.find((f) => f.index === i))
    .filter((f): f is TorrentFileInfo => f !== undefined);
  const selectable = folderFiles.filter((f) => !f.completed);
  const allSelected = selectable.length > 0 && selectable.every((f) => f.selected);
  const someSelected = selectable.some((f) => f.selected);

  return (
    <div
      role="treeitem"
      data-tree-row
      data-tree-path={treePath}
      data-tree-kind="folder"
      tabIndex={-1}
      onMouseDown={(event) => {
        if (event.target instanceof HTMLElement && event.target.closest("button, input")) return;
        event.preventDefault();
        event.currentTarget.focus();
      }}
      className="windows95-text hover:bg-surface focus-visible:outline-text absolute top-0 left-0 flex w-full cursor-pointer items-center gap-1 px-1 py-0.5 text-left select-none focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
      style={{
        height: 20,
        transform: `translateY(${virtualStart}px)`,
        paddingLeft: `${depth * 12 + 2}px`,
      }}
    >
      {onToggleSelection && type === "torrent" && (
        <Checkbox
          checked={allSelected}
          indeterminate={someSelected && !allSelected}
          disabled={selectable.length === 0}
          onChange={() => onToggleSelection(folderIndices, !allSelected)}
          aria-label={t("torrent.select.folder", { name: node.name })}
          className="size-3"
          data-vim-target="folder-check"
        />
      )}
      <Button
        variant="bare"
        size="none"
        type="button"
        aria-expanded={isOpen}
        data-vim-target="folder"
        data-tree-activate
        className="focus-visible:outline-text flex min-w-0 flex-1 items-center gap-1 text-left outline-none focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
        onClick={onToggleFolder}
      >
        {isOpen ? (
          <ChevronDown className="size-3 shrink-0" />
        ) : (
          <ChevronRight className="size-3 shrink-0" />
        )}
        {type === "player" && anchorPath != null && (
          <TreeRowNumber rows={rows ?? []} anchorPath={anchorPath} rowPath={treePath} />
        )}
        <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4 shrink-0" />
        <span className="truncate font-bold" title={node.name}>
          {node.name}
        </span>
        <span className="text-hint ml-auto min-w-16 shrink-0 text-right whitespace-nowrap tabular-nums">
          {formatBytes(
            node.files.reduce((s, f) => s + f.size, 0) +
              node.children.reduce(
                (s, c) =>
                  s +
                  c.files.reduce((s2, f) => s2 + f.size, 0) +
                  c.children.reduce((s3, cc) => s3 + cc.files.reduce((s4, f) => s4 + f.size, 0), 0),
                0,
              ),
          )}
        </span>
      </Button>
    </div>
  );
}
