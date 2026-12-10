import { openPath } from "@tauri-apps/plugin-opener";

import { tr } from "@/lib/locale/i18n.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";

export function joinMediaPath(basePath: string, relativePath: string): string {
  return `${basePath.replace(/[\\/]+$/, "")}/${relativePath.replace(/^[/\\\\]+/, "")}`;
}

export async function openFileInPlayer(filePath: string) {
  const normalized = filePath.replaceAll(/\//g, "\\");
  const [, error] = await attempt(openPath(normalized));

  if (error !== null) {
    showError(tr("player.folder.open.failed"), formatErrorDetail(error));
  }
}
