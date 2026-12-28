import type {
  NotificationAtoms,
  NoticeSignalOptions,
  NoticeSignalStore,
} from "@/types/store/notification";
import { systemApi } from "@/api/system.api";
import { SCHEMA_VERSIONS } from "@/config/persistence/schema.versions.config";
import { createPersistCtx } from "@/lib/core/persistence/persisted.utils";
import type { Cell } from "@/types/core/signal";
import { settingsAtoms } from "@/store/settings.store";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isArray } from "@hullperse/hp_utils/is";
import {
  isDismissedEntry,
  isNotificationItem,
  NOTIF_STORE_KEY,
  notificationSignature,
  pruneDismissed,
  readLegacyNotifs,
  resolveNotifPersist,
  targetKey,
  unreadCountOf,
} from "@/store/notification/notification.persistence";

export { resolveNotifPersist };
import type {
  DismissedEntry,
  NotificationItem,
  NotificationTarget,
} from "@/types/core/notification";

export const NOTIF_SCHEMA_VER = SCHEMA_VERSIONS.notifications;

const DEDUP_MS = 20_000;
const MAX_ITEMS = 100;

let nextNotificationId = 1;

function createNotifSigStore(options: NoticeSignalOptions = {}): NoticeSignalStore {
  const { persistor, finishAdopt, mirror, unreadCount, items, dismissed, atoms, showToast } =
    logicPart1({ options });

  const handle: NoticeSignalStore = {
    atoms,
    persistor,
    add: (title, type = "info", message?, eventKey?, options?) => {
      const now = Date.now();
      const target = options?.target;
      const signature = notificationSignature(type, title, message, target);
      const prunedDismissed = pruneDismissed(dismissed.get(), now);

      const condition = prunedDismissed.some((entry) =>
        eventKey && entry.eventKey ? entry.eventKey === eventKey : entry.signature === signature,
      );

      if (condition) {
        return -1;
      }

      const current = items.get();
      const existing = current.find((item) =>
        eventKey && item.eventKey
          ? item.eventKey === eventKey
          : item.title === title &&
            item.message === message &&
            item.type === type &&
            targetKey(item.target) === targetKey(target) &&
            (Boolean(eventKey) || now - item.timestamp < DEDUP_MS),
      );

      if (existing) {
        if (eventKey) return existing.id;
        let unreadDelta = 0;
        items.set(
          current.map((item) => {
            if (item.id !== existing.id) return item;
            unreadDelta = item.read ? 1 : 0;

            return { ...item, timestamp: now, read: false };
          }),
        );
        unreadCount.set(unreadCount.get() + unreadDelta);

        return existing.id;
      }

      const id = nextNotificationId++;
      const item: NotificationItem = {
        id,
        type,
        title,
        message,
        ...(eventKey ? { eventKey } : {}),
        ...(target ? { target } : {}),
        ...(options?.silent ? { silent: true } : {}),
        ...(options?.popupOnly ? { popupOnly: true } : {}),
        timestamp: now,
        read: false,
      };
      items.set([item, ...current].slice(0, MAX_ITEMS));

      if (!options?.popupOnly) unreadCount.set(unreadCount.get() + 1);

      if (!options?.silent) showToast(title, message ?? null, target ?? null, options?.system);

      return id;
    },
    update: (id, patch, options) => {
      const current = items.get();

      if (!current.some((item) => item.id === id)) return;
      items.set(
        current.map((item) =>
          item.id === id
            ? {
                ...item,
                ...(patch.title !== undefined ? { title: patch.title } : {}),
                ...(patch.message !== undefined ? { message: patch.message } : {}),
                ...(patch.type !== undefined ? { type: patch.type } : {}),
                ...(patch.progress !== undefined ? { progress: patch.progress } : {}),
                timestamp: Date.now(),
              }
            : item,
        ),
      );

      if (options?.system === true) {
        const updated = items.get().find((item) => item.id === id);

        if (!updated) return;
        showToast(updated.title, updated.message ?? null, updated.target ?? null, true);
      }
    },
    clear: (id) => {
      const current = items.get();
      const removed = current.find((i) => i.id === id);
      const next = current.filter((i) => i.id !== id);
      const nextDismissed = removed
        ? pruneDismissed(
            [
              {
                signature: notificationSignature(
                  removed.type,
                  removed.title,
                  removed.message,
                  removed.target,
                ),
                ...(removed.eventKey ? { eventKey: removed.eventKey } : {}),
                at: Date.now(),
              },
              ...dismissed.get(),
            ],
            Date.now(),
          )
        : dismissed.get();
      items.set(next);
      dismissed.set(nextDismissed);
      unreadCount.set(unreadCountOf(next));
    },
    clearAll: () => {
      const now = Date.now();
      const current = items.get();
      const nextDismissed = pruneDismissed(
        current.reduce<DismissedEntry[]>(
          (entries, item) => [
            {
              signature: notificationSignature(item.type, item.title, item.message, item.target),
              ...(item.eventKey ? { eventKey: item.eventKey } : {}),
              at: now,
            },
            ...entries,
          ],
          dismissed.get(),
        ),
        now,
      );
      items.set([]);
      dismissed.set(nextDismissed);
      unreadCount.set(0);
    },
    markAllRead: () => {
      items.set(items.get().map((i) => ({ ...i, read: true })));
      unreadCount.set(0);
    },
    markRead: (id) => {
      const next = items.get().map((i) => (i.id === id ? { ...i, read: true } : i));
      items.set(next);
      unreadCount.set(unreadCountOf(next));
    },
  };

  finishAdopt(() => ({ items: mirror.items, dismissed: mirror.dismissed }), {
    remove: NOTIF_STORE_KEY,
  });

  return handle;
}

const notifications = createNotifSigStore();

export const notificationAtoms = notifications.atoms;
export const addNotification = notifications.add;
export const updateNotification = notifications.update;
export const clearNotification = notifications.clear;
export const clearAllNotifications = notifications.clearAll;
export const markAllNotifsRead = notifications.markAllRead;
export const markNotificationRead = notifications.markRead;

export function resetNotifAtoms(): void {
  notificationAtoms.items.set([]);
  notificationAtoms.dismissed.set([]);
  notificationAtoms.unreadCount.set(0);
  nextNotificationId = 1;
}

function logicPart1({
  options,
}: {
  options: import("@/types/store/notification").NoticeSignalOptions;
}) {
  let restoredMaxId = 0;
  const { store, persistor, finishAdopt } = createPersistCtx({
    storeName: "notifications",
    short: "notification",
    schemaVersion: NOTIF_SCHEMA_VER,
    getStorage: options.getStorage,
    debounceMs: options.debounceMs,
    onFallback: (get) => {
      const migrated = readLegacyNotifs(get);

      if (!migrated) return null;
      restoredMaxId = migrated.maxId;

      return { data: migrated.data, schemaVersion: NOTIF_SCHEMA_VER };
    },
  });

  const persisted = persistor.read();
  const persistedData = persisted ? persisted.data : {};
  const persistedItems = isArray(persistedData.items)
    ? persistedData.items
        .filter(isNotificationItem)
        .filter((item) => !item.progress && !item.popupOnly)
    : [];
  const persistedDismissed = isArray(persistedData.dismissed)
    ? persistedData.dismissed.filter(isDismissedEntry)
    : [];

  if (persisted) {
    restoredMaxId = persistedItems.reduce((max, item) => Math.max(max, item.id), 0);
  }

  const mirror: Record<string, unknown> = { items: persistedItems, dismissed: persistedDismissed };
  const rawItems = store.atom("items", persistedItems);
  const rawDismissed = store.atom("dismissed", persistedDismissed);
  const unreadCount = store.atom("unreadCount", unreadCountOf(persistedItems));
  const items: Cell<NotificationItem[]> = {
    id: rawItems.id,
    get: rawItems.get,
    set: (value: NotificationItem[]) => {
      rawItems.set(value);
      mirror.items = value;
    },
    update: (fn: (value: NotificationItem[]) => NotificationItem[]) => {
      const next = fn(rawItems.get());
      rawItems.set(next);
      mirror.items = next;
    },
    reset: () => {
      rawItems.reset();
      mirror.items = rawItems.get();
    },
    subscribe: rawItems.subscribe,
  };
  const dismissed: Cell<DismissedEntry[]> = {
    id: rawDismissed.id,
    get: rawDismissed.get,
    set: (value: DismissedEntry[]) => {
      rawDismissed.set(value);
      mirror.dismissed = value;
    },
    update: (fn: (value: DismissedEntry[]) => DismissedEntry[]) => {
      const next = fn(rawDismissed.get());
      rawDismissed.set(next);
      mirror.dismissed = next;
    },
    reset: () => {
      rawDismissed.reset();
      mirror.dismissed = rawDismissed.get();
    },
    subscribe: rawDismissed.subscribe,
  };
  const atoms: NotificationAtoms = {
    items,
    dismissed,
    unreadCount,
  };

  store.subscribeAll(() => {
    const items = isArray(mirror.items)
      ? mirror.items.filter(
          (item): item is NotificationItem => isNotificationItem(item) && !item.popupOnly,
        )
      : [];
    persistor.write({ items, dismissed: mirror.dismissed });
  });

  nextNotificationId = Math.max(nextNotificationId, restoredMaxId + 1);

  const showToast = (
    title: string,
    message: string | null,
    target: NotificationTarget | null | undefined,
    system: boolean | undefined,
  ): void => {
    if (!(system ?? true)) return;
    const mode = settingsAtoms.notificationPopups.get();

    if (mode !== "system" && mode !== "both") return;
    systemApi
      .showToast(title, message, target ?? null)
      .catch((error) => reportBackgroundError("notification.system-toast", error));
  };

  return { persistor, finishAdopt, mirror, unreadCount, items, dismissed, atoms, showToast };
}
