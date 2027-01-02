import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  getMangaLibrary: vi.fn(),
  getMangaHistory: vi.fn(),
  getMangaCachedDetails: vi.fn(),
  refreshMangaChapters: vi.fn(),
}));

vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaLibrary: mocks.getMangaLibrary,
  getMangaHistory: mocks.getMangaHistory,
  getMangaCachedDetails: mocks.getMangaCachedDetails,
  refreshMangaChapters: mocks.refreshMangaChapters,
}));

import { mangaLibraryAllKey } from "@/api/manga.api";
import type { LibraryCopy, MangaDetails, MangaHit } from "@/api/manga.api";
import { useMangaDetailData } from "@/hooks/manga/detail.hook";
import {
  useEnsureMangaHistory,
  useMangaLibraryEntry,
  useMangaHistoryRows,
} from "@/hooks/manga/index.context";
import { cachedDetailsKey, DETAILS_FRESH_MS } from "@/lib/manga/detail.refresh.utils";
import { patchMangaLibraryRead } from "@/lib/manga/library.cache.utils";
import { MangaIndexProvider } from "@/routes/components/manga/index.provider.manga";

function libraryItem(id: string): LibraryCopy {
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

function details(id: string, chapterKeys: readonly string[] = ["1", "2"]): MangaDetails {
  return {
    title: hit(id, { cover: "https://cover/1.jpg" }),
    description: null,
    authors: [],
    artists: [],
    genres: [],
    release: null,
    chapters: chapterKeys.map((key) => ({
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

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

const renderCounts = new Map<string, number>();

function EntryProbe({ id }: { id: string }) {
  renderCounts.set(id, (renderCounts.get(id) ?? 0) + 1);
  const entry = useMangaLibraryEntry("mangadex", id);

  return <span data-testid={`entry-${id}`}>{entry ? `${entry.read}/${entry.unread}` : "-"}</span>;
}

beforeEach(() => {
  renderCounts.clear();
  mocks.getMangaLibrary.mockReset();
  mocks.getMangaHistory.mockReset();
  mocks.getMangaCachedDetails.mockReset();
  mocks.refreshMangaChapters.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("manga index provider", () => {
  it("shares one library query and loads history lazily", async () => {
    const items = Array.from({ length: 60 }, (_, index) => libraryItem(`id-${index}`));
    const client = createClient();

    mocks.getMangaLibrary.mockResolvedValue({ items, statuses: [] });
    mocks.getMangaHistory.mockResolvedValue([
      {
        itemId: "1",
        source: "mangadex",
        mangaId: "id-1",
        title: "Title id-1",
        chapterKey: "1",
        chapterId: "1",
        openedAt: 1,
      },
    ]);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <MangaIndexProvider>{children}</MangaIndexProvider>
      </QueryClientProvider>
    );
    const { result } = renderHook(
      () => ({ rows: useMangaHistoryRows(), ensure: useEnsureMangaHistory() }),
      { wrapper },
    );

    await waitFor(() => {
      expect(mocks.getMangaLibrary).toHaveBeenCalledTimes(1);
    });
    expect(mocks.getMangaHistory).not.toHaveBeenCalled();

    act(() => {
      result.current.ensure();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(1);
    });
    expect(mocks.getMangaHistory).toHaveBeenCalledTimes(1);
  });

  it("rerenders only changed entries after a narrow library patch", async () => {
    const items = Array.from({ length: 60 }, (_, index) => libraryItem(`id-${index}`));
    const client = createClient();

    mocks.getMangaLibrary.mockResolvedValue({ items, statuses: [] });
    render(
      <QueryClientProvider client={client}>
        <MangaIndexProvider>
          {items.map((item) => (
            <EntryProbe key={item.id} id={item.mangaId} />
          ))}
        </MangaIndexProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("entry-id-0").textContent).toBe("1/2");
    });
    renderCounts.clear();
    act(() => {
      patchMangaLibraryRead(client, "mangadex", "id-1", ["1", "2"]);
    });

    await waitFor(() => {
      expect(screen.getByTestId("entry-id-1").textContent).toBe("2/1");
    });
    expect(renderCounts.get("id-0")).toBeUndefined();
    expect(renderCounts.get("id-1")).toBe(1);
    expect(renderCounts.get("id-2")).toBeUndefined();
    expect(mocks.getMangaLibrary).toHaveBeenCalledTimes(1);
  });
});

describe("manga detail data", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={clientRef.current}>{children}</QueryClientProvider>
  );
  let clientRef: { current: QueryClient };

  beforeEach(() => {
    clientRef = { current: createClient() };
  });

  it("shows cached details without calling the fresh IPC on a fresh cache", async () => {
    mocks.getMangaCachedDetails.mockResolvedValue(details("1"));
    mocks.refreshMangaChapters.mockResolvedValue(details("1"));
    const { result } = renderHook(() => useMangaDetailData("mangadex", "1", false), { wrapper });

    await waitFor(() => {
      expect(result.current.data?.title.id).toBe("1");
    });
    expect(mocks.getMangaCachedDetails).toHaveBeenCalledTimes(1);
    expect(mocks.refreshMangaChapters).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(false);
  });

  it("falls back to the fresh IPC on a cache miss", async () => {
    mocks.getMangaCachedDetails.mockResolvedValue(null);
    mocks.refreshMangaChapters.mockResolvedValue(details("2"));
    const { result } = renderHook(() => useMangaDetailData("mangadex", "2", false), { wrapper });

    await waitFor(() => {
      expect(result.current.data?.title.id).toBe("2");
    });
    expect(mocks.getMangaCachedDetails).toHaveBeenCalledTimes(1);
    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);
  });

  it("revalidates stale cached details once and shows a newly added chapter", async () => {
    const client = clientRef.current;

    client.setQueryData(cachedDetailsKey("mangadex", "4"), details("4"), {
      updatedAt: Date.now() - DETAILS_FRESH_MS - 1,
    });
    mocks.refreshMangaChapters.mockResolvedValue(details("4", ["1", "2", "3"]));
    const first = renderHook(() => useMangaDetailData("mangadex", "4", false), { wrapper });

    await waitFor(() => {
      expect(first.result.current.data?.chapters).toHaveLength(3);
    });
    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);

    first.unmount();
    const second = renderHook(() => useMangaDetailData("mangadex", "4", false), { wrapper });

    await waitFor(() => {
      expect(second.result.current.data?.chapters).toHaveLength(3);
    });
    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);
  });

  it("forces a manual refresh of a fresh cache and shows added chapters", async () => {
    mocks.getMangaCachedDetails.mockResolvedValue(details("5"));
    mocks.refreshMangaChapters.mockResolvedValue(details("5", ["1", "2", "3"]));
    const { result } = renderHook(() => useMangaDetailData("mangadex", "5", false), { wrapper });

    await waitFor(() => {
      expect(result.current.data?.chapters).toHaveLength(2);
    });
    expect(mocks.refreshMangaChapters).not.toHaveBeenCalled();

    act(() => {
      result.current.refresh.mutate();
    });
    await waitFor(() => {
      expect(result.current.data?.chapters).toHaveLength(3);
    });
    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);
    expect(result.current.refresh.isPending).toBe(false);
    expect(result.current.refresh.error).toBeNull();
  });

});

describe("manga detail library and races", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={clientRef.current}>{children}</QueryClientProvider>
  );
  let clientRef: { current: QueryClient };

  beforeEach(() => {
    clientRef = { current: createClient() };
  });

  it("patches the affected library item on explicit refresh without invalidating the library", async () => {
    const untouched = libraryItem("other");
    const client = clientRef.current;

    client.setQueryData(mangaLibraryAllKey, {
      items: [libraryItem("3"), untouched],
      statuses: [],
    });
    mocks.getMangaCachedDetails.mockResolvedValue(details("3"));
    mocks.refreshMangaChapters.mockResolvedValue(details("3"));
    const { result } = renderHook(() => useMangaDetailData("mangadex", "3", false), { wrapper });

    await waitFor(() => {
      expect(result.current.data).toBeTruthy();
    });
    act(() => {
      result.current.refresh.mutate();
    });
    await waitFor(() => {
      expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      const data = client.getQueryData<{ items: LibraryCopy[] }>(mangaLibraryAllKey);

      expect(data?.items[0]?.cover).toBe("https://cover/1.jpg");
    });
    const data = client.getQueryData<{ items: LibraryCopy[] }>(mangaLibraryAllKey);

    expect(data?.items[1]).toBe(untouched);
    expect(client.isFetching({ queryKey: mangaLibraryAllKey })).toBe(0);
  });

  it("discards an older auto refresh result after a manual refresh", async () => {
    const client = clientRef.current;
    let resolveAuto: ((value: MangaDetails) => void) | undefined;
    let resolveManual: ((value: MangaDetails) => void) | undefined;

    mocks.refreshMangaChapters
      .mockImplementationOnce(
        () =>
          new Promise<MangaDetails>((resolve) => {
            resolveAuto = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<MangaDetails>((resolve) => {
            resolveManual = resolve;
          }),
      );
    client.setQueryData(cachedDetailsKey("mangadex", "6"), details("6"), {
      updatedAt: Date.now() - DETAILS_FRESH_MS - 1,
    });
    const { result } = renderHook(() => useMangaDetailData("mangadex", "6", false), { wrapper });

    await waitFor(() => {
      expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);
    });
    act(() => {
      result.current.refresh.mutate();
    });
    await waitFor(() => {
      expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(2);
    });
    await act(async () => {
      resolveManual?.(details("6", ["1", "2", "3", "4"]));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.data?.chapters).toHaveLength(4);
    });
    await act(async () => {
      resolveAuto?.(details("6", ["1", "2", "3"]));
      for (let index = 0; index < 6; index += 1) await Promise.resolve();
    });
    expect(result.current.data?.chapters).toHaveLength(4);
    expect(
      client.getQueryData<MangaDetails>(cachedDetailsKey("mangadex", "6"))?.chapters,
    ).toHaveLength(4);
    expect(result.current.refresh.error).toBeNull();
  });

  it("deduplicates an auto refresh under StrictMode and cancels it on unmount", async () => {
    const client = clientRef.current;
    let resolveAuto: ((value: MangaDetails) => void) | undefined;

    mocks.refreshMangaChapters.mockImplementationOnce(
      () =>
        new Promise<MangaDetails>((resolve) => {
          resolveAuto = resolve;
        }),
    );
    client.setQueryData(cachedDetailsKey("mangadex", "7"), details("7"), {
      updatedAt: Date.now() - DETAILS_FRESH_MS - 1,
    });
    const strictWrapper = ({ children }: { children: ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </StrictMode>
    );
    const { result, unmount } = renderHook(() => useMangaDetailData("mangadex", "7", false), {
      wrapper: strictWrapper,
    });

    await waitFor(() => {
      expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);
    });
    expect(result.current.data?.chapters).toHaveLength(2);
    unmount();
    await Promise.resolve();
    await act(async () => {
      resolveAuto?.(details("7", ["1", "2", "3"]));
      for (let index = 0; index < 6; index += 1) await Promise.resolve();
    });
    expect(mocks.refreshMangaChapters).toHaveBeenCalledTimes(1);
    expect(
      client.getQueryData<MangaDetails>(cachedDetailsKey("mangadex", "7"))?.chapters,
    ).toHaveLength(2);
  });
});
