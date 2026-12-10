import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getMangaLibrary: vi.fn(),
  refreshMangaChapters: vi.fn(),
}));

vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaLibrary: mocks.getMangaLibrary,
  refreshMangaChapters: mocks.refreshMangaChapters,
}));

import { refreshMangaLibrary } from "@/lib/manga/libraryRefresh.utils";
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
    status: "reading",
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
  mocks.refreshMangaChapters.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  patchSettings({ mangaSourceNsfw: initialNsfw });
});

describe("manga library refresh", () => {
  it("refreshes every saved title with its source visibility setting", async () => {
    patchSettings({ mangaSourceNsfw: { ...initialNsfw, mangadex: true } });
    const progress = vi.fn();

    const result = await refreshMangaLibrary({ onProgress: progress });

    expect(mocks.refreshMangaChapters.mock.calls).toEqual([
      ["mangadex", "one", true, true],
      ["readmanga", "two", false, true],
    ]);
    expect(progress.mock.calls.map(([value]) => value)).toEqual([
      { done: 0, total: 2, failed: 0 },
      { done: 1, total: 2, failed: 0 },
      { done: 2, total: 2, failed: 0 },
    ]);
    expect(result).toEqual({ done: 2, total: 2, failed: 0 });
  });

  it("retries transient failures before counting an item", async () => {
    vi.useFakeTimers();
    mocks.refreshMangaChapters
      .mockRejectedValueOnce(new Error("Network"))
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);

    const run = refreshMangaLibrary();
    await vi.advanceTimersByTimeAsync(1500);
    const result = await run;

    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ done: 2, total: 2, failed: 0 });
  });

  it("counts a permanent failure once and keeps going", async () => {
    mocks.refreshMangaChapters
      .mockRejectedValueOnce(new Error("Blocked"))
      .mockResolvedValueOnce(undefined);

    const result = await refreshMangaLibrary();

    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ done: 2, total: 2, failed: 1 });
  });

  it("stops before the first request when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const result = await refreshMangaLibrary({ signal: controller.signal });

    expect(mocks.refreshMangaChapters).not.toHaveBeenCalled();
    expect(result).toEqual({ done: 0, total: 2, failed: 0 });
  });
});
