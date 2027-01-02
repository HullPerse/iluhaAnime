import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  getMangaReads: vi.fn(),
  getMangaSearchMeta: vi.fn(),
}));

vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaReads: mocks.getMangaReads,
  getMangaSearchMeta: mocks.getMangaSearchMeta,
}));

import { mangaLibraryAllKey, mangaReadKeys } from "@/api/manga.api";
import type { LibraryCopy, MangaDetails, MangaHit } from "@/api/manga.api";
import { useMangaChapterCounts } from "@/hooks/manga/chapter.counts.hook";
import {
  patchLibraryDetails,
  patchMangaLibraryRead,
  recordLibraryReadKeys,
} from "@/lib/manga/library.cache.utils";
import {
  historyEntryIndex,
  libraryItemIndex,
  libraryStatusIndex,
} from "@/lib/manga/library.index.utils";
import { deriveLibraryView } from "@/lib/manga/library.utils";
import type { HistoryEntry } from "@/types/manga/history";

function libraryItem(id: string, patch: Partial<LibraryCopy> = {}): LibraryCopy {
  return {
    id,
    source: "mangadex",
    mangaId: id,
    title: `Title ${id}`,
    cover: null,
    rating: "safe",
    status: "reading",
    unread: 2,
    read: 1,
    updatedAt: 1,
    lastReadAt: 1,
    ...patch,
  };
}

function hit(id: string, patch: Partial<MangaHit> = {}): MangaHit {
  return {
    id,
    title: `Title ${id}`,
    cover: null,
    suggestive: false,
    rating: "safe",
    aliases: [],
    externalIds: { anilist: null, mal: null },
    ...patch,
  };
}

function details(id: string, chapters: readonly string[]): MangaDetails {
  return {
    title: hit(id, { cover: "https://cover/1.jpg" }),
    description: null,
    authors: [],
    artists: [],
    genres: [],
    release: null,
    chapters: chapters.map((key) => ({
      id: key,
      number: key,
      volume: null,
      key,
      title: null,
      language: "ru",
      group: null,
      locked: false,
      lockReason: null,
      availableAt: null,
      branch: null,
    })),
  };
}

function seedLibrary(client: QueryClient, items: readonly LibraryCopy[]) {
  const snapshot = { items, statuses: [] };

  client.setQueryData(mangaLibraryAllKey, snapshot);

  return snapshot;
}

beforeEach(() => {
  mocks.getMangaReads.mockReset();
  mocks.getMangaSearchMeta.mockReset();
});

describe("manga library indexes", () => {
  it("reuses item, status and history maps for unchanged arrays", () => {
    const items = [libraryItem("a"), libraryItem("b")];
    const statuses = [{ id: "reading", label: "Reading", color: "#000" }];
    const history: HistoryEntry[] = [
      {
        itemId: "1",
        source: "mangadex",
        mangaId: "a",
        title: "Title a",
        chapterKey: "1",
        chapterId: "1",
        openedAt: 1,
      },
    ];

    expect(libraryItemIndex(items)).toBe(libraryItemIndex(items));
    expect(libraryStatusIndex(statuses)).toBe(libraryStatusIndex(statuses));
    expect(historyEntryIndex(history)).toBe(historyEntryIndex(history));
    expect(libraryItemIndex(items).get("mangadex:b")?.id).toBe("b");
  });

  it("derives filters and keeps favourite-first sorting without mutating input", () => {
    const items = [
      libraryItem("a", { title: "Alpha", status: "reading", favourite: false }),
      libraryItem("b", { title: "Beta", status: "planned", favourite: true }),
      libraryItem("c", { title: "Gamma", status: "reading", favourite: false }),
    ];
    const original = items.map((item) => item.id);
    const view = deriveLibraryView(items, "reading", "", "title", "asc");

    expect(view.available.map((item) => item.id)).toEqual(["a", "c"]);
    expect(view.matching).toBe(items);
    expect(view.items.map((item) => item.id)).toEqual(["a", "c"]);
    expect(items.map((item) => item.id)).toEqual(original);

    const searched = deriveLibraryView(items, "", "beta", "title", "desc");

    expect(searched.items.map((item) => item.id)).toEqual(["b"]);
    expect(searched.available).toBe(items);
  });

  it("returns a stable chapter-count map and requests only missing hits", async () => {
    mocks.getMangaSearchMeta.mockResolvedValue([{ id: "b", chapters: 12 }]);
    const hits = [hit("a", { chapters: 5 }), hit("b")];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(() => useMangaChapterCounts("mangadex", hits), {
      wrapper,
    });

    await waitFor(() => {
      expect(result.current.get("b")).toBe(12);
    });
    const counts = result.current;

    expect(mocks.getMangaSearchMeta).toHaveBeenCalledWith("mangadex", ["b"]);
    rerender();
    expect(result.current).toBe(counts);
    expect(result.current.get("b")).toBe(12);
  });
});

describe("manga library cache patches", () => {
  it("updates only the affected item after a read mark", () => {
    const client = new QueryClient();
    const untouched = libraryItem("b");
    const snapshot = seedLibrary(client, [libraryItem("a"), untouched]);

    expect(patchMangaLibraryRead(client, "mangadex", "a", ["1", "2"])).toBe(true);
    const next = client.getQueryData<typeof snapshot>(mangaLibraryAllKey);

    expect(next?.items[0]).toMatchObject({ read: 2, unread: 1 });
    expect(next?.items[1]).toBe(untouched);
    expect(patchMangaLibraryRead(client, "mangadex", "a", ["1", "2"])).toBe(false);
    expect(client.getQueryData(mangaLibraryAllKey)).toBe(next);
  });

  it("patches details with cached reads and fetches reads only when needed", async () => {
    mocks.getMangaReads.mockResolvedValue(["1", "2"]);
    const client = new QueryClient();
    const untouched = libraryItem("b");
    seedLibrary(client, [
      libraryItem("a", { read: 1, unread: 2 }),
      untouched,
    ]);
    client.setQueryData(mangaReadKeys("mangadex", "a"), ["1"]);
    patchLibraryDetails(client, "mangadex", "a", details("a", ["1", "2", "3"]));
    let next = client.getQueryData<{ items: LibraryCopy[] }>(mangaLibraryAllKey);

    expect(next?.items[0]).toMatchObject({
      cover: "https://cover/1.jpg",
      read: 1,
      unread: 2,
    });
    expect(next?.items[1]).toBe(untouched);
    expect(mocks.getMangaReads).not.toHaveBeenCalled();

    client.removeQueries({ queryKey: mangaReadKeys("mangadex", "a") });
    client.setQueryData(mangaLibraryAllKey, {
      items: [libraryItem("a", { read: 1, unread: 2 })],
      statuses: [],
    });
    patchLibraryDetails(client, "mangadex", "a", details("a", ["1", "2", "3"]));

    await waitFor(() => {
      const patched = client.getQueryData<{ items: LibraryCopy[] }>(mangaLibraryAllKey);

      expect(patched?.items[0]).toMatchObject({ read: 2, unread: 1 });
    });
    expect(mocks.getMangaReads).toHaveBeenCalledWith("mangadex", "a");
    expect(client.isFetching({ queryKey: mangaLibraryAllKey })).toBe(0);
    next = client.getQueryData<{ items: LibraryCopy[] }>(mangaLibraryAllKey);
    expect(next?.items[0]?.cover).toBe("https://cover/1.jpg");
  });

  it("merges newly read keys into the read cache and library item", async () => {
    const client = new QueryClient();

    seedLibrary(client, [libraryItem("a", { read: 0, unread: 3 })]);
    client.setQueryData(mangaReadKeys("mangadex", "a"), ["1"]);
    await recordLibraryReadKeys(client, "mangadex", "a", ["1", "2"]);

    expect(client.getQueryData(mangaReadKeys("mangadex", "a"))).toEqual(["1", "2"]);
    expect(client.getQueryData<{ items: LibraryCopy[] }>(mangaLibraryAllKey)?.items[0]).toMatchObject({
      read: 2,
      unread: 1,
    });
  });
});
