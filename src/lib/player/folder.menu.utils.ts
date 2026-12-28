import { openPath } from "@tauri-apps/plugin-opener";
import { FolderOpen } from "lucide-react";

import { ignore } from "@/lib/core/shared/promise.utils";
import type { ContextMenuEntry } from "@/types/ui/context.menu";

export function folderMenuEntries(path: string): ContextMenuEntry[] {
  return [
    {
      kind: "item",
      id: "open-folder",
      label: "player.files.open.folder",
      icon: FolderOpen,
      onSelect: () => {
        ignore(openPath(path));
      },
    },
  ];
}
