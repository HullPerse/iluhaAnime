import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { WATCHER_EVENTS } from "@/lib/core/watchers/events.watcher.utils";
import type { FolderContentChanged } from "@/types/core/watcher";

export function useFolderChanged(
  handler: (payload: FolderContentChanged) => void,
  options?: { enabled?: boolean; errorTag?: string },
): void {
  useTauriEvent<FolderContentChanged>(
    WATCHER_EVENTS.folderContentChanged,
    (event) => handler(event.payload),
    options,
  );
}
