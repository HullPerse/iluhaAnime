import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { IpcError } from "@/lib/core/system/ipcError.utils";
import MangaSearch from "@/routes/components/manga/search/view.search";
import { mangaQuery, mangaSearchSource } from "@/store/manga.store";

const fixture = vi.hoisted(() => ({
  page: {
    items: [
      {
        id: "one",
        title: "Sample manga",
        cover: null,
        status: "ongoing",
        rating: "safe",
      },
    ],
    hasNext: false,
  },
}));
const metadata = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() =>
  vi.fn(
    async (
      _source: string,
      _query: string,
      _page: number,
      _nsfw: boolean,
      _showRx: boolean,
      _person: unknown,
      _limit?: number
    ) => fixture.page
  )
);
const sourceRows = vi.hoisted(() => vi.fn(async () => [{ id: "mangalib", enabled: true }]));
vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaLibrary: async () => ({ items: [], statuses: [] }),
  getMangaSources: sourceRows,
  getMangaSearchMeta: metadata,
  searchManga: search,
}));

const initialQuery = mangaQuery.get();
const initialSource = mangaSearchSource.get();
afterEach(() => {
  cleanup();
  mangaQuery.set(initialQuery);
  mangaSearchSource.set(initialSource);
  metadata.mockReset();
  search.mockReset();
  search.mockResolvedValue(fixture.page);
  sourceRows.mockReset();
  sourceRows.mockResolvedValue([{ id: "mangalib", enabled: true }]);
});

it("updates a result in place when its chapter total arrives", async () => {
  mangaQuery.set("Sample");
  mangaSearchSource.set(null);
  const chapters = Promise.withResolvers<{ id: string; chapters: number }[]>();
  metadata.mockReturnValue(chapters.promise);
  const commit = vi.fn();
  render(
    <Profiler id="manga-search" onRender={commit}>
      <QueryClientProvider client={new QueryClient()}>
        <MangaSearch />
      </QueryClientProvider>
    </Profiler>
  );
  const catalog = within(await screen.findByRole("region", { name: "MangaLib" }));
  const card = await catalog.findByRole("button", { name: "Sample manga" });
  expect(catalog.getByText("Продолжается")).toBeTruthy();
  expect(catalog.queryByTitle("Всего глав: 313")).toBeNull();

  commit.mockClear();
  await act(async () => chapters.resolve([{ id: "one", chapters: 313 }]));

  const count = await catalog.findByTitle("Всего глав: 313");
  expect(count.textContent).toBe("313 гл.");
  expect(catalog.getByRole("button", { name: "Sample manga" })).toBe(card);
  expect(commit.mock.calls.map(([, phase]) => phase)).toEqual(["update"]);
});

it("keeps a refreshing empty source in place and promotes it below filled ones", async () => {
  sourceRows.mockResolvedValue([
    { id: "mangalib", enabled: true },
    { id: "mangadex", enabled: true },
    { id: "readmanga", enabled: true },
  ]);
  let mangaLibCalls = 0;
  const retried = Promise.withResolvers<typeof fixture.page>();
  search.mockImplementation(async (source: string) => {
    if (source === "mangalib") {
      mangaLibCalls += 1;

      return mangaLibCalls === 1
        ? Promise.reject(new IpcError("Blocked", "blocked"))
        : retried.promise;
    }

    if (source === "readmanga") throw new IpcError("Blocked", "blocked");

    return fixture.page;
  });
  metadata.mockResolvedValue([]);
  mangaQuery.set("Sample");
  mangaSearchSource.set(null);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MangaSearch />
    </QueryClientProvider>
  );

  const labels = () =>
    screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"));

  await waitFor(() => {
    expect(labels()).toEqual(["MangaDex", "MangaLib", "ReadManga"]);
  });
  const pending = within(screen.getByRole("region", { name: "MangaLib" }));
  fireEvent.click(pending.getByRole("button", { name: "Обновить" }));
  expect(labels()).toEqual(["MangaDex", "MangaLib", "ReadManga"]);

  await act(async () => retried.resolve(fixture.page));
  await waitFor(() => {
    expect(labels()).toEqual(["MangaDex", "MangaLib", "ReadManga"]);
  });
  expect(await pending.findByRole("button", { name: "Sample manga" })).toBeTruthy();

  act(() => mangaSearchSource.set("readmanga"));
  const failed = within(await screen.findByRole("region", { name: "ReadManga" }));
  expect(await failed.findByText("Источник ограничил доступ.")).toBeTruthy();
  expect(failed.getByRole("button", { name: "Повторить" })).toBeTruthy();
});
