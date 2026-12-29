import type { FocusEvent as ReactFocusEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { applyFolderSelection } from "@/lib/torrent/torrent.tree.utils";
import { activateTreeRow, findRow, rowElement, runRowAction } from "@/lib/ui/tree.row.utils";
import { resolveTreeArrow, resolveTreeMove } from "@/lib/core/ui/tree.arrow.utils";
import { setVimCount, vimAtoms } from "@/store/vim.store";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { FilePriority, Item, TorrentFileInfo } from "@/types/torrent/torrent";
import type { TorrentTreeKeyAction } from "@/types/ui/file.torrent";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";

const TORRENT_TREE_KEYBINDS: ResolvedHotkeyDef<TorrentTreeKeyAction>[] = [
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

const TORR_FILE_ACT_BY_KEY: Partial<Record<TorrentTreeKeyAction, string>> = {
  rowExternal: "external",
  rowBuiltin: "builtin",
  rowUpscale: "upscale",
  rowReveal: "reveal",
};

export function useTorrentFileTree({
  flatItems,
  open,
  scrollRef,
  toggle,
  onFilePriorityChange,
  id,
  onResume,
  onToggle,
  files,
}: {
  flatItems: Item[];
  open: Set<string>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  toggle: (key: string) => void;
  onFilePriorityChange:
    | ((id: number, fileIndices: number[], priority: FilePriority) => void)
    | undefined;
  id: number;
  onResume: (() => void) | undefined;
  onToggle: ((id: number, indices: number[]) => void) | undefined;
  files: TorrentFileInfo[];
}) {
  const treeRows = useMemo<TreeRow[]>(() => {
    const stack: string[] = [];

    return flatItems.map((item, index) => {
      const path = item.kind === "folder" ? item.node.name + item.depth : `file:${item.file.index}`;
      const parent = item.depth === 0 ? "" : (stack[item.depth - 1] ?? "");
      stack[item.depth] = String(index);
      stack.length = item.depth + 1;

      return item.kind === "folder"
        ? {
            path,
            depth: item.depth,
            kind: "folder",
            expanded: open.has(path),
            parent,
          }
        : {
            path,
            depth: item.depth,
            kind: "file",
            expanded: false,
            parent,
          };
    });
  }, [flatItems, open]);

  const [anchorPath, setAnchorPath] = useState<string | null>(null);

  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const path = pendingFocus.current;

    if (!path) return;
    pendingFocus.current = null;
    findRow(scrollRef.current, path)?.focus();
  }, [open, scrollRef]);

  useResolvedHotkeys<TorrentTreeKeyAction>(TORRENT_TREE_KEYBINDS, {
    ignore: (event) => {
      const row = rowElement(event.target);

      if (!row || !scrollRef.current?.contains(row)) return true;

      return Boolean(row.closest("[data-hotkeys-disabled]"));
    },
    onAction: (action, event) => {
      const row = rowElement(event.target);
      const path = row?.dataset.treePath;

      if (!path) return;

      if (action === "treeActivate" || action === "rowSearch") {
        activateTreeRow(row);

        return;
      }

      if (action === "treeUp" || action === "treeDown") {
        const count = vimAtoms.count.get();
        setVimCount("");
        const step = count === "" ? 1 : Math.max(Number.parseInt(count, 10) || 1, 1);
        const next = resolveTreeMove(treeRows, path, (action === "treeUp" ? -1 : 1) * step);

        if (next) findRow(scrollRef.current, next)?.focus();

        return;
      }

      const torrentFileAction = TORR_FILE_ACT_BY_KEY[action];

      if (torrentFileAction !== undefined) {
        setVimCount("");

        if (row.dataset.treeKind !== "file") return;
        runRowAction(row, torrentFileAction);

        return;
      }

      const result = resolveTreeArrow(treeRows, path, action === "treeCollapse" ? "left" : "right");

      if (!result) return;

      if (result.kind === "focus") {
        findRow(scrollRef.current, result.path)?.focus();

        return;
      }

      pendingFocus.current = result.path;
      toggle(result.path);
    },
  });

  const handleToggleFile = (index: number, completed: boolean, selected: boolean) => {
    if (completed) return;
    onFilePriorityChange?.(id, [index], selected ? "do_not_download" : "normal");

    if (!selected) onResume?.();
  };

  const handleToggleFolder = (indices: number[], target: boolean) => {
    onToggle?.(id, applyFolderSelection(files, indices, target));

    if (target) onResume?.();
  };

  const handleFocus = useCallback<(event: ReactFocusEvent<HTMLDivElement, Element>) => void>(
    (event) => {
      const row = rowElement(event.target);

      if (!row || !scrollRef.current?.contains(row)) return;
      const path = row.dataset.treePath;

      if (path) setAnchorPath(path);
    },
    [scrollRef, setAnchorPath],
  );

  return { treeRows, anchorPath, handleToggleFile, handleToggleFolder, handleFocus };
}
