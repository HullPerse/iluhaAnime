import type { Persistor } from "@/types/core/persist";
import type { Cell } from "@/types/core/signal";
import type {
  DismissedEntry,
  NotifAddOpts,
  NotificationItem,
  NotificationType,
} from "@/types/core/notification";

export interface NotificationAtoms {
  items: Cell<NotificationItem[]>;
  dismissed: Cell<DismissedEntry[]>;
  unreadCount: Cell<number>;
}

export interface NoticeSignalOptions {
  getStorage?: () => Storage | undefined;
  debounceMs?: number;
}

export interface NoticeSignalStore {
  atoms: NotificationAtoms;
  persistor: Persistor;
  add: (
    title: string,
    type?: NotificationType,
    message?: string,
    eventKey?: string,
    options?: NotifAddOpts,
  ) => number;
  update: (
    id: number,
    patch: Partial<Pick<NotificationItem, "title" | "message" | "type" | "progress">>,
    options?: { system?: boolean },
  ) => void;
  clear: (id: number) => void;
  clearAll: () => void;
  markAllRead: () => void;
  markRead: (id: number) => void;
}
