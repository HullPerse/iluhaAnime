import { openPath } from "@tauri-apps/plugin-opener";

import { translate } from "@/lib/locale/i18n.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { attempt, reportBackgroundError, toError } from "@hullperse/hp_utils/attempt";
import { isString, readProperty } from "@hullperse/hp_utils/is";
import { formatDistToNowOwn } from "@/lib/core/search/distance.utils";
import { openAnimeDeepLink } from "@/store/deeplink.store";
import { addNotification, notificationAtoms, updateNotification } from "@/store/notification.store";
import { settingsAtoms } from "@/store/settings.store";
import type { Locale } from "@/types/core/i18n";
import type { NotifTargetResult } from "@/types/core/notification";
import type {
  NotificationFilter,
  NotificationItem,
  NotificationTarget,
  ShowNotifData,
} from "@/types/core/notification";

export function showError(title: string, body: string): void {
  addNotification(title, "error", body);
}

const MAX_ERROR_DETAIL = 500;

function cleanErrorText(text: string): string {
  const single = text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^Error:\s*/i, "");

  if (single.length <= MAX_ERROR_DETAIL) return single;

  return `${single.slice(0, MAX_ERROR_DETAIL - 1)}…`;
}

/**
 * Turns a caught value into the short, human-readable detail line a notification
 * shows under its title. Keeps the first message only and drops stack noise.
 */
export function formatErrorDetail(error: unknown): string {
  if (error === null || error === undefined) return "";

  if (typeof error === "string") return cleanErrorText(error);

  if (error instanceof Error) return cleanErrorText(error.message || error.name);

  const message = readProperty(error, "message", isString);

  return cleanErrorText(message || toError(error).message);
}

const MISSING_PATH_ERROR = /no path was found|no such file or directory|os error 2/i;

export function formatScanErrorDetail(error: unknown): string {
  const detail = formatErrorDetail(error);

  if (MISSING_PATH_ERROR.test(detail)) return translate("notification.scan.path.missing");

  return detail;
}

export function showErrorOnce(eventKey: string, title: string, body: string): void {
  const id = addNotification(title, "error", body, eventKey);

  if (id <= 0) return;
  const existing = notificationAtoms.items.get().find((item) => item.id === id);

  if (existing && (existing.title !== title || existing.message !== body)) {
    updateNotification(id, { title, message: body });
  }
}

export function showInfo(title: string, body?: string): void {
  addNotification(title, "info", body);
}

export function showWarning(title: string, body?: string): void {
  addNotification(title, "warning", body);
}

export function formatNotifCopy(item: NotificationItem): string {
  const lines = [`[${item.type}] ${item.title}`];

  if (item.message) lines.push(item.message);
  lines.push(new Date(item.timestamp).toLocaleString());

  return lines.join("\n");
}

export function formatRelativeTime(timestamp: number, locale: Locale): string {
  return formatDistToNowOwn(timestamp, locale);
}

export function resolveNotifText(payload: ShowNotifData): {
  title: string;
  body: string;
} {
  const title = payload.titleKey
    ? translate(toLocaleKey(payload.titleKey), payload.titleVars)
    : (payload.title ?? "");
  const body = payload.bodyKey
    ? translate(toLocaleKey(payload.bodyKey), payload.bodyVars)
    : (payload.body ?? "");

  return { body, title };
}

export async function openNotifTgt(target: NotificationTarget): Promise<NotifTargetResult> {
  if (target.source === "folder") {
    const [, error] = await attempt(openPath(target.path));

    if (error === null) return "opened";
    reportBackgroundError("notification.open.folder", error);

    return "failed";
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    showWarning(translate("network.offline.title"), translate("network.action.unavailable"));

    return "failed";
  }

  if (!settingsAtoms.anilistTabEnabled.get()) return "tab-disabled";
  openAnimeDeepLink(target);

  return "opened";
}

export const COPIED_FEEDBACK_MS = 1500;

export function getVisNotifs(
  allItems: NotificationItem[],
  currentFilter: NotificationFilter,
): NotificationItem[] {
  if (currentFilter === "downloads") return [];
  const visible = allItems.filter((item) => !item.popupOnly);

  if (currentFilter === "all") return visible;

  return visible.filter((i) => i.type === currentFilter);
}
