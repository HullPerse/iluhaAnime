import {
  mockConvertFileSrc,
  mockInvoke,
  mockOpenPath as openPathSpy,
  mockWriteText as writeTextSpy,
} from "@/tests/mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  copyNotification,
  formatErrorDetail,
  openNotificationTarget,
  showError,
  formatRelativeTime,
  resolveNotificationText,
} from "@/lib/core/ui/notification.utils";
import { systemApi } from "@/api/system.api";
import { deeplinkAtoms } from "@/store/deeplink.store";
import {
  addNotification,
  clearNotification,
  markNotificationRead,
  notificationAtoms,
  resolveNotificationPersisted,
  updateNotification,
} from "@/store/notification.store";
import { patchSettings } from "@/store/settings.store";
import type { AniListId } from "@/types/core/types";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mockInvoke,
  convertFileSrc: mockConvertFileSrc,
}));

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
  writeText: writeTextSpy,
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openPath: openPathSpy,
}));

beforeEach(() => {
  openPathSpy.mockImplementation((..._args: unknown[]) => Promise.resolve());
  notificationAtoms.items.set([]);
  notificationAtoms.unreadCount.set(0);
});

describe("notification helpers", () => {
  it("helpers add a real notification item to the store", () => {
    showError("Oops", "Details");
    const items = notificationAtoms.items.get();
    expect(items).toHaveLength(1);
    expect(items[0].type).toBe("error");
    expect(items[0].title).toBe("Oops");
    expect(items[0].message).toBe("Details");
  });
});

describe("formatErrorDetail", () => {
  it("drops the Error prefix and collapses whitespace", () => {
    expect(formatErrorDetail("Error:   disk\n  is full ")).toBe("disk is full");
  });

  it("reads the message of an Error instance", () => {
    expect(formatErrorDetail(new Error("no opener"))).toBe("no opener");
  });

  it("reads a plain object message without requiring an Error class", () => {
    expect(formatErrorDetail({ message: "payload rejected" })).toBe("payload rejected");
  });

  it("caps very long details", () => {
    const detail = formatErrorDetail("x".repeat(1_200));
    expect(detail).toHaveLength(500);
    expect(detail.endsWith("…")).toBe(true);
  });

  it("returns an empty string for missing values", () => {
    expect(formatErrorDetail(null)).toBe("");
    expect(formatErrorDetail(undefined)).toBe("");
  });
});

describe("torrent health notifications", () => {
  afterEach(() => {
    notificationAtoms.dismissed.set([]);
  });

  it("keeps a repeated warning read and suppresses it after dismissal", () => {
    const key = "torrent-health:fixture:external:episode-1";
    const options = { system: false };
    const id = addNotification("Torrent needs attention", "warning", "Changed file", key, options);

    markNotificationRead(id);
    addNotification("Torrent needs attention", "warning", "Changed file", key, options);
    expect(notificationAtoms.items.get()).toMatchObject([{ id, read: true }]);
    expect(notificationAtoms.unreadCount.get()).toBe(0);

    clearNotification(id);
    addNotification("Torrent needs attention", "warning", "Changed file", key, options);
    expect(notificationAtoms.items.get()).toHaveLength(0);

    addNotification("Torrent needs attention", "warning", "Changed file", `${key}-other`, options);
    expect(notificationAtoms.unreadCount.get()).toBe(1);
  });
});

describe("copyNotification", () => {
  const item = {
    id: 1,
    type: "error" as const,
    title: "Oops",
    message: "Something broke",
    timestamp: 1_700_000_000_000,
    read: false,
  };

  beforeEach(() => {
    writeTextSpy.mockReset();
  });

  it("copies type, title, message and local timestamp", async () => {
    await copyNotification(item);
    expect(writeTextSpy).toHaveBeenCalledWith(
      `[error] Oops\nSomething broke\n${new Date(item.timestamp).toLocaleString()}`
    );
  });

  it("omits the message line when absent", async () => {
    await copyNotification({ ...item, message: undefined });
    expect(writeTextSpy).toHaveBeenCalledWith(
      `[error] Oops\n${new Date(item.timestamp).toLocaleString()}`
    );
  });
});

describe("openNotificationTarget", () => {
  beforeEach(() => {
    openPathSpy.mockReset();
    openPathSpy.mockResolvedValue(undefined);
    deeplinkAtoms.target.set(null);
    patchSettings({ anilistTabEnabled: true });
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });

  it("routes an anime target through the deep-link store", async () => {
    await expect(openNotificationTarget({ source: "anilist", id: 21 as AniListId })).resolves.toBe(
      "opened"
    );
    expect(deeplinkAtoms.target.get()).toEqual({ source: "anilist", id: 21 });
    expect(openPathSpy).not.toHaveBeenCalled();
  });

  it("refuses an anime target when the anime tab is disabled", async () => {
    patchSettings({ anilistTabEnabled: false });
    await expect(openNotificationTarget({ source: "anilist", id: 21 as AniListId })).resolves.toBe(
      "tab-disabled"
    );
    expect(deeplinkAtoms.target.get()).toBeNull();
  });

  it("reveals the download folder for a folder target", async () => {
    await expect(
      openNotificationTarget({ source: "folder", path: "D:\\Anime\\Show" })
    ).resolves.toBe("opened");
    expect(openPathSpy).toHaveBeenCalledWith("D:\\Anime\\Show");
    expect(deeplinkAtoms.target.get()).toBeNull();
  });

  it("reports a failure when the folder cannot be opened", async () => {
    openPathSpy.mockRejectedValueOnce(new Error("no opener"));
    await expect(
      openNotificationTarget({ source: "folder", path: "D:\\Anime\\Show" })
    ).resolves.toBe("failed");
  });
});

describe("resolveNotificationText", () => {
  it("passes through plain title/body payloads", () => {
    expect(resolveNotificationText({ body: "World", title: "Hello" })).toEqual({
      body: "World",
      title: "Hello",
    });
  });

  it("falls back to empty strings when nothing is provided", () => {
    expect(resolveNotificationText({})).toEqual({ body: "", title: "" });
  });
});

describe("formatRelativeTime", () => {
  it("formats past timestamps with a suffix in both locales", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
      const twoHoursAgo = Date.now() - 2 * 3_600_000;
      expect(formatRelativeTime(twoHoursAgo, "ru")).toBe("около 2 часов назад");
    } finally {
      vi.useRealTimers();
    }
  });

  it("formats future timestamps with a forward suffix", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
      const inTwoHours = Date.now() + 2 * 3_600_000;
      expect(formatRelativeTime(inTwoHours, "ru")).toBe("приблизительно через 2 часа");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("popup mode gating for system toasts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    mockInvoke.mockReset();
  });

  async function shownSystemToasts(): Promise<Array<{ title: string }>> {
    await vi.waitFor(() => {
      expect(mockInvoke.mock.calls.some((call) => call[0] === "show_toast")).toBe(true);
    });

    return mockInvoke.mock.calls
      .filter((call) => call[0] === "show_toast")
      .map((call) => call[1] as { title: string });
  }

  it("sends a system toast when popups are system-only", async () => {
    patchSettings({ notificationPopups: "system" });
    addNotification("Hello", "info", "World");
    const toasts = await shownSystemToasts();
    expect(toasts.map((toast) => toast.title)).toContain("Hello");
  });

  it("sends a system toast when popups cover both channels", async () => {
    patchSettings({ notificationPopups: "both" });
    addNotification("Hello", "info", "World");
    const toasts = await shownSystemToasts();
    expect(toasts.map((toast) => toast.title)).toContain("Hello");
  });

  it("skips the system toast for in-app-only popups", () => {
    const showToast = vi.spyOn(systemApi, "showToast");
    patchSettings({ notificationPopups: "inapp" });
    addNotification("Hello", "info", "World");
    expect(showToast).not.toHaveBeenCalled();
    expect(notificationAtoms.items.get()).toHaveLength(1);
  });

  it("skips the system toast when popups are off", () => {
    const showToast = vi.spyOn(systemApi, "showToast");
    patchSettings({ notificationPopups: "off" });
    addNotification("Hello", "info", "World");
    expect(showToast).not.toHaveBeenCalled();
    expect(notificationAtoms.items.get()).toHaveLength(1);
  });

  it("shows repeat clicks as new toasts when each carries unique content", () => {
    patchSettings({ notificationPopups: "both" });
    const first = addNotification("Preview", "info", "Body #1", "toast-preview:1");
    const second = addNotification("Preview", "info", "Body #2", "toast-preview:2");
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(0);
    expect(second).not.toBe(first);
    expect(notificationAtoms.items.get()).toHaveLength(2);
  });

  it("honors a per-notification system opt-out", () => {
    const showToast = vi.spyOn(systemApi, "showToast");
    patchSettings({ notificationPopups: "both" });
    addNotification("Hello", "info", "World", undefined, { system: false });
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe("progress notifications", () => {
  beforeEach(() => {
    notificationAtoms.dismissed.set([]);
    notificationAtoms.items.set([]);
    notificationAtoms.unreadCount.set(0);
    window.localStorage.removeItem("notifications");
    window.localStorage.removeItem("iluha.v1.notifications");
  });

  it("add returns the item id so callers can update it later", () => {
    const id = addNotification("Deleting", "info", "Show", "evt-progress-1", { system: false });
    expect(id).toBeGreaterThan(0);
    expect(notificationAtoms.items.get()[0].id).toBe(id);
  });

  it("update patches one item without adding or bumping unread", () => {
    const id = addNotification("Deleting", "info", "Show", undefined, { system: false });
    const unread = notificationAtoms.unreadCount.get();
    updateNotification(id, { message: "Gone", progress: false, type: "success" });
    const items = notificationAtoms.items.get();
    const unreadCount = notificationAtoms.unreadCount.get();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ message: "Gone", progress: false, type: "success" });
    expect(unreadCount).toBe(unread);
  });

  it("update ignores unknown ids", () => {
    updateNotification(999_999, { type: "error" });
    expect(notificationAtoms.items.get()).toHaveLength(0);
  });

  it("rehydration drops in-progress items", () => {
    const now = Date.now();
    const progress = {
      id: 11,
      read: false,
      timestamp: now,
      title: "Deleting",
      type: "info" as const,
      progress: true,
    };
    const done = { id: 12, read: false, timestamp: now, title: "Gone", type: "success" as const };
    const merged = resolveNotificationPersisted({ dismissed: [], items: [progress, done] }, true);
    expect(merged?.items.map((item) => item.id)).toEqual([12]);
  });
});
