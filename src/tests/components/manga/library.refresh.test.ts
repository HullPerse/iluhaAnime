import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  getMangaLibrary: vi.fn(),
  refreshMangaChapters: vi.fn(),
}));

vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaLibrary: mocks.getMangaLibrary,
  refreshMangaChapters: mocks.refreshMangaChapters,
}));

import { refreshMangaLibrary } from "@/lib/manga/library.refresh.utils";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const items = [
  {
    id: "one",
    mangaId: "one",
    title: "One",
    source: "mangadex",
    cover: null,
    rating: "safe",
    status: "reading",
    unread: 0,
    read: 0,
    updatedAt: 0,
    lastReadAt: 0,
  },
  {
    id: "two",
    mangaId: "two",
    title: "Two",
    source: "readmanga",
    cover: null,
    rating: "safe",
    status: "on_hold",
    unread: 0,
    read: 0,
    updatedAt: 0,
    lastReadAt: 0,
  },
];

const initialNsfw = settingsAtoms.mangaSourceNsfw.get();

beforeEach(() => {
  mocks.getMangaLibrary.mockResolvedValue({ items, statuses: [] });
  mocks.refreshMangaChapters.mockReset();
  mocks.refreshMangaChapters.mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
  patchSettings({ mangaSourceNsfw: initialNsfw });
});

describe("manga library refresh", () => {
  it("refreshes every saved title with its source visibility setting", async () => {
    patchSettings({ mangaSourceNsfw: { ...initialNsfw, mangadex: true } });
    const progress = vi.fn();

    const result = await refreshMangaLibrary({ onProgress: progress, scope: "Все" });

    expect(mocks.refreshMangaChapters.mock.calls).toEqual([
      ["mangadex", "one", true, true],
      ["readmanga", "two", false, true],
    ]);
    expect(progress.mock.calls.map(([value]) => value)).toEqual([
      { done: 0, total: 2, failed: 0, scope: "Все" },
      { done: 1, total: 2, failed: 0, scope: "Все" },
      { done: 2, total: 2, failed: 0, scope: "Все" },
    ]);
    expect(result).toEqual({ done: 2, total: 2, failed: 0, scope: "Все" });
  });

  it("limits the run to the requested status", async () => {
    const result = await refreshMangaLibrary({ status: "on_hold", scope: "Пауза" });

    expect(mocks.refreshMangaChapters.mock.calls).toEqual([["readmanga", "two", false, true]]);
    expect(result).toEqual({ done: 1, total: 1, failed: 0, scope: "Пауза" });
  });

  it("returns before the first request when the status has no titles", async () => {
    const progress = vi.fn();

    const result = await refreshMangaLibrary({
      status: "dropped",
      scope: "Брошено",
      onProgress: progress,
    });

    expect(mocks.refreshMangaChapters).not.toHaveBeenCalled();
    expect(progress.mock.calls.map(([value]) => value)).toEqual([
      { done: 0, total: 0, failed: 0, scope: "Брошено" },
    ]);
    expect(result).toEqual({ done: 0, total: 0, failed: 0, scope: "Брошено" });
  });

  it("reports chapter updates from the refreshed details", async () => {
    const notification = { newChapters: 2, statusChange: null };
    mocks.refreshMangaChapters.mockResolvedValue({ notification });
    const onNotification = vi.fn();

    await refreshMangaLibrary({ onNotification });

    expect(onNotification.mock.calls).toEqual([
      [items[0], notification],
      [items[1], notification],
    ]);
  });

  it("retries transient failures before counting an item", async () => {
    vi.useFakeTimers();
    mocks.refreshMangaChapters
      .mockRejectedValueOnce(new Error("Network"))
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    const run = refreshMangaLibrary();
    await vi.advanceTimersByTimeAsync(1500);
    const result = await run;

    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ done: 2, total: 2, failed: 0, scope: "" });
  });

  it("counts a permanent failure once and keeps going", async () => {
    mocks.refreshMangaChapters
      .mockRejectedValueOnce(new Error("Blocked"))
      .mockResolvedValueOnce({});

    const result = await refreshMangaLibrary();

    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ done: 2, total: 2, failed: 1, scope: "" });
  });

  it("stops before the first request when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const result = await refreshMangaLibrary({ signal: controller.signal });

    expect(mocks.refreshMangaChapters).not.toHaveBeenCalled();
    expect(result).toEqual({ done: 0, total: 2, failed: 0, scope: "" });
  });
});
