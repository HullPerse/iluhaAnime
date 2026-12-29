import type { Cell } from "@hullperse/hp_utils/types";
import { ChevronDown, ChevronRight, EyeOff, X } from "lucide-react";
import ContextMenu from "@/components/shared/context.menu.component";
import TreeRowNumber from "@/components/shared/tree.number.component";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { FolderNode } from "@/types/torrent/torrent";
import { folderMenuEntries } from "@/lib/player/folder.menu.utils";
import FileSelection from "@/routes/components/player/file.selection.player";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { Target } from "@/types/player/file.selection";
import type { ContextMenuEntry } from "@/types/ui/context.menu";

function FolderHeader({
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
  node: FolderNode;
  open: Set<string>;
  toggle: (path: string) => void;
  treeRows: TreeRow[];
  focusAnchor: Cell<string | null>;
  onHide: ((path: string) => void) | undefined;
  t: ReturnType<typeof useI18n>["t"];
  countAll: number;
  onGenerate: ((path: string, name: string) => void) | undefined;
  isGenerating: boolean | undefined;
  onRemove: ((path: string) => void) | undefined;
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

export default FolderHeader;
