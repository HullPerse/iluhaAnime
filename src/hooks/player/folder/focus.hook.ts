import { useLayoutEffect } from "react";

import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { clickRowActionButton } from "@/lib/core/hotkeys/dispatch.hotkeys.utils";
import { resolveTreeArrow } from "@/lib/core/ui/tree.arrow.utils";
import { moveRingFocus } from "@/lib/ui/tree.focus.utils";
import { findRow, rowElement, runRowAction } from "@/lib/ui/tree.row.utils";
import { setVimCount } from "@/store/vim.store";
import type { FolderFocusOptions, TreeKeyAction } from "@/types/ui/player/folder";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";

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

export function useFolderFocus({
  node,
  treeRows,
  focusRow,
  pendingFocus,
  treeRef,
  toggle,
}: FolderFocusOptions) {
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
}
