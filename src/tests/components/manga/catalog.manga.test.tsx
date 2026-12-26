import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { catalogFiltersQuery } from "@/lib/manga/catalogBrowse.utils";
import { parseMangaCatalogLink } from "@/lib/manga/catalogLink.utils";
import MangaCatalog from "@/routes/components/manga/catalog/view.catalog";
import {
  mangaCatalogFilters,
  mangaCatalogDraft,
  mangaCatalogPage,
  mangaCatalogQuery,
  mangaCatalogSource,
  mangaDetail,
  pendingMangaCatalogLink,
  queueMangaCatalogLink,
  selectMangaCatalogSource,
} from "@/store/manga.store";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const fixture = vi.hoisted(() => ({
  capabilities: {
    source: "mangalib",
    supportsEmptyQuery: true,
    supportsRandom: true,
    sorts: [
      { id: "rating_score", label: "По рейтингу" },
      { id: "views", label: "По просмотрам" },
    ],
    sortTypes: [
      { id: "desc", label: "По убыванию" },
      { id: "asc", label: "По возрастанию" },
    ],
    filters: [
      {
        key: "statuses",
        label: "Статус",
        kind: "multi" as const,
        options: [
          { id: "2", label: "Продолжается" },
          { id: "1", label: "Завершён" },
        ],
      },
      {
        key: "genres",
        label: "Жанры",
        kind: "multi" as const,
        options: [{ id: "32", label: "Драма" }],
      },
      {
        key: "tags",
        label: "Теги",
        kind: "multi" as const,
        options: [{ id: "304", label: "Реализм" }],
      },
      {
        key: "tagsExclude",
        label: "Исключить теги",
        kind: "multi" as const,
        options: [{ id: "304", label: "Реализм" }],
      },
      { key: "year", label: "Год", kind: "range" as const, options: [] },
    ],
  },
  page: (id: string, hasNext: boolean) => ({
    items: [
      {
        id,
        title: "Sample manga",
        cover: null,
        status: "ongoing",
        rating: "safe",
        chapters: 12,
      },
    ],
    hasNext,
  }),
}));

const browse = vi.hoisted(() =>
  vi.fn<(source: string, query: string, page: number, filters: unknown) => Promise<unknown>>()
);
const capabilities = vi.hoisted(() => vi.fn(async () => fixture.capabilities));
const sources = vi.hoisted(() => vi.fn<() => Promise<{ id: string; enabled: boolean }[]>>());
const writeText = vi.hoisted(() => vi.fn<(value: string) => Promise<void>>());

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText }));

vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaLibrary: async () => ({ items: [], statuses: [] }),
  getMangaSources: sources,
  getMangaCatalogFilters: capabilities,
  fetchMangaCatalog: browse,
}));

const initial = {
  source: mangaCatalogSource.get(),
  draft: mangaCatalogDraft.get(),
  query: mangaCatalogQuery.get(),
  page: mangaCatalogPage.get(),
  filters: mangaCatalogFilters.get(),
};

sources.mockResolvedValue([{ id: "mangalib", enabled: true }]);

afterEach(() => {
  cleanup();
  mangaCatalogSource.set(initial.source);
  mangaCatalogDraft.set(initial.draft);
  mangaCatalogQuery.set(initial.query);
  mangaCatalogPage.set(initial.page);
  mangaCatalogFilters.set(initial.filters);
  pendingMangaCatalogLink.set(null);
  patchSettings({ mangaCatalogFiltersBySource: {} });
  mangaDetail.set(null);
  browse.mockReset();
  writeText.mockReset();
  capabilities.mockClear();
  vi.useRealTimers();
});

it("keeps each source's last filters and opens another source at page one", async () => {
  const user = userEvent.setup();
  sources.mockResolvedValueOnce([
    { id: "mangalib", enabled: true },
    { id: "mangadex", enabled: true },
  ]);
  patchSettings({
    mangaCatalogFiltersBySource: {
      mangalib: { statuses: ["1"] },
      mangadex: { statuses: ["ongoing"] },
    },
  });
  selectMangaCatalogSource("mangalib");
  browse.mockResolvedValue(fixture.page("one", false));
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  fireEvent.click(await screen.findByRole("button", { name: "По просмотрам" }));
  const chooser = screen.getByRole("combobox", { name: "Источники" });
  await user.click(chooser);
  await user.click(await screen.findByRole("option", { name: "MangaDex" }));
  await screen.findByRole("region", { name: "MangaDex" });
  expect(browse.mock.lastCall).toEqual(["mangadex", "", 1, { statuses: ["ongoing"] }]);

  await user.click(chooser);
  await user.click(await screen.findByRole("option", { name: "MangaLib" }));
  await screen.findByRole("region", { name: "MangaLib" });
  expect(mangaCatalogFilters.get()).toEqual({ statuses: ["1"], sortBy: "views", sortType: "desc" });
});

it("opens the shared catalog state without saving the sender's filters", async () => {
  sources.mockResolvedValueOnce([{ id: "mangadex", enabled: true }]);
  patchSettings({ mangaCatalogFiltersBySource: { mangadex: { statuses: ["ongoing"] } } });
  queueMangaCatalogLink({
    source: "mangadex",
    query: "Yotsuba",
    page: 2,
    filters: { statuses: ["completed"] },
  });
  browse.mockResolvedValue(fixture.page("two", false));
  renderCatalog();

  await screen.findByRole("region", { name: "MangaDex" });
  expect(browse.mock.calls).toEqual([["mangadex", "Yotsuba", 2, { statuses: ["completed"] }]]);
  expect(settingsAtoms.mangaCatalogFiltersBySource.get()).toEqual({
    mangadex: { statuses: ["ongoing"] },
  });
});

it("keeps the active catalog when a link points to a disabled source", async () => {
  queueMangaCatalogLink({ source: "mangadex", query: "", page: 2, filters: {} });
  browse.mockResolvedValue(fixture.page("one", false));
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  expect(browse.mock.calls).toEqual([["mangalib", "", 1, {}]]);
  expect(pendingMangaCatalogLink.get()).toBeNull();
});

it("copies the current catalog state", async () => {
  writeText.mockResolvedValue(undefined);
  browse.mockResolvedValue(fixture.page("two", false));
  mangaCatalogQuery.set("Sample");
  mangaCatalogPage.set(2);
  mangaCatalogFilters.set({ statuses: ["1"] });
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  fireEvent.click(screen.getByRole("button", { name: "Скопировать ссылку на каталог" }));

  expect(writeText).toHaveBeenCalledTimes(1);
  expect(parseMangaCatalogLink(writeText.mock.lastCall?.[0] ?? "")).toEqual({
    source: "mangalib",
    query: "Sample",
    page: 2,
    filters: { statuses: ["1"] },
  });
});

it("prefetches exactly one next page and reuses it on navigation", async () => {
  browse.mockImplementation(async (_source, _query, page) => ({
    items: [{ ...fixture.page("one", false).items[0], title: `Page ${page}` }],
    hasNext: page === 1,
  }));
  renderCatalog();

  await screen.findByRole("button", { name: "Page 1" });
  await waitFor(() => expect(browse.mock.calls.map((call) => call[2])).toEqual([1, 2]));
  fireEvent.click(screen.getByRole("button", { name: "Следующая страница" }));
  await screen.findByRole("button", { name: "Page 2" });
  expect(browse.mock.calls.map((call) => call[2])).toEqual([1, 2]);
});

it("retains inactive filter metadata beyond the general ten-minute cache lifetime", async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  const options = catalogFiltersQuery("mangalib", false, false);

  await client.fetchQuery(options);
  await vi.advanceTimersByTimeAsync(11 * 60_000);
  expect(await client.fetchQuery(options)).toEqual(fixture.capabilities);
  expect(capabilities).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
  await client.fetchQuery(options);
  expect(capabilities).toHaveBeenCalledTimes(2);
  client.clear();
});

it("preserves next and previous navigation when a page has no visible titles", async () => {
  browse.mockImplementation(async (_source, _query, page) =>
    page === 1 ? { items: [], hasNext: true } : fixture.page("two", false)
  );
  renderCatalog();

  await screen.findByText("По этим фильтрам ничего не найдено.");
  fireEvent.click(screen.getByRole("button", { name: "Следующая страница" }));
  const card = await screen.findByRole("button", { name: "Sample manga" });
  fireEvent.click(card);
  expect(mangaDetail.get()).toEqual({ source: "mangalib", id: "two", title: "Sample manga" });
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Предыдущая страница" }).disabled
  ).toBe(false);
});

it("retries filter metadata independently while keeping the catalog results visible", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  capabilities.mockRejectedValueOnce({ code: "Blocked" });
  renderCatalog();

  const alert = within(await screen.findByRole("alert"));
  expect(alert.getByText("Не удалось загрузить фильтры каталога.")).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Sample manga" })).toBeTruthy();
  fireEvent.click(alert.getByRole("button", { name: "Повторить" }));
  expect(await screen.findByRole("button", { name: "Фильтры" })).toBeTruthy();
});

it("loads filter metadata after a transient network failure without a manual retry", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  capabilities.mockRejectedValueOnce(new Error("Network"));
  renderCatalog();

  expect(await screen.findByRole("button", { name: "Фильтры" })).toBeTruthy();
  expect(capabilities).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("discards the previous catalog state when the selected source is disabled", async () => {
  sources.mockResolvedValueOnce([{ id: "mangadex", enabled: true }]);
  browse.mockResolvedValue(fixture.page("one", false));
  mangaCatalogDraft.set("saved draft");
  mangaCatalogQuery.set("old search");
  mangaCatalogPage.set(4);
  mangaCatalogFilters.set({ sortBy: "rating_score" });
  renderCatalog();

  expect(await screen.findByRole("region", { name: "MangaDex" })).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Поиск по каталогу" }).value).toBe(
    ""
  );
  expect(browse.mock.calls).toEqual([["mangadex", "", 1, {}]]);
});

function renderCatalog() {
  patchSettings({ language: "ru", modalAnimation: false, animateModalContent: false });

  if (typeof Element.prototype.scrollIntoView !== "function") {
    (Element.prototype as unknown as Record<string, unknown>).scrollIntoView = () => undefined;
  }

  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MangaCatalog />
    </QueryClientProvider>
  );
}

it("renders the default source catalog", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  renderCatalog();

  const region = within(await screen.findByRole("region", { name: "MangaLib" }));
  expect(await region.findByRole("button", { name: "Sample manga" })).toBeTruthy();
  expect(browse).toHaveBeenCalledWith("mangalib", "", 1, {});
});

it("requests the next page from the catalog pagination", async () => {
  browse.mockImplementation(async (_source, _query, page) =>
    fixture.page(page === 1 ? "one" : "two", true)
  );
  renderCatalog();

  const region = within(await screen.findByRole("region", { name: "MangaLib" }));
  await region.findByRole("button", { name: "Sample manga" });
  fireEvent.click(screen.getByRole("button", { name: "Следующая страница" }));

  await waitFor(() => expect(browse).toHaveBeenLastCalledWith("mangalib", "", 2, {}));
});

it("applies a catalog filter from the dialog and returns to the first page", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  mangaCatalogPage.set(3);
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  fireEvent.click(await screen.findByRole("button", { name: "Фильтры" }));

  const dialog = within(await screen.findByRole("dialog"));
  const additional = within(dialog.getByRole("region", { name: "Дополнительные фильтры" }));
  expect(additional.getAllByRole("slider")).toHaveLength(2);
  fireEvent.click(dialog.getByRole("checkbox", { name: "Завершён" }));
  fireEvent.click(dialog.getByRole("button", { name: "Применить" }));

  await waitFor(() =>
    expect(browse).toHaveBeenLastCalledWith("mangalib", "", 1, { statuses: ["1"] })
  );
  expect(within(screen.getByRole("button", { name: "Фильтры" })).getByText("1")).toBeTruthy();
});

it("searches tags and cycles through include, exclude and clear before applying", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  fireEvent.click(await screen.findByRole("button", { name: "Фильтры" }));

  const dialog = within(await screen.findByRole("dialog"));
  const content = within(dialog.getByRole("region", { name: "Жанры и теги" }));
  expect(content.getByRole("checkbox", { name: "Драма" })).toBeTruthy();
  fireEvent.click(dialog.getByRole("tab", { name: /Теги/ }));
  const search = dialog.getByRole("searchbox", { name: "Найти тег" });
  fireEvent.change(search, { target: { value: "школа" } });
  expect(dialog.getByText("Совпадений нет")).toBeTruthy();
  fireEvent.change(search, { target: { value: "РЕАЛ" } });

  const tag = dialog.getByRole("checkbox", { name: "Реализм" });
  expect(tag.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(tag);
  expect(tag.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(tag);
  expect(dialog.getByRole("checkbox", { name: "Реализм (исключено)" })).toBe(tag);
  expect(tag.getAttribute("aria-checked")).toBe("mixed");
  fireEvent.click(tag);
  expect(tag.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(tag);
  fireEvent.click(tag);
  expect(mangaCatalogFilters.get()).toEqual({});

  fireEvent.click(dialog.getByRole("button", { name: "Применить" }));
  await waitFor(() =>
    expect(browse).toHaveBeenLastCalledWith("mangalib", "", 1, { tags: [], tagsExclude: ["304"] })
  );
});

it("toggles the sort direction when the active sort is clicked again", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  const sortBar = within(screen.getByRole("region", { name: "Сортировка" }));
  fireEvent.click(sortBar.getByRole("button", { name: "По рейтингу" }));

  await waitFor(() =>
    expect(browse).toHaveBeenLastCalledWith("mangalib", "", 1, {
      sortBy: "rating_score",
      sortType: "asc",
    })
  );
  fireEvent.click(sortBar.getByRole("button", { name: "По рейтингу" }));

  await waitFor(() =>
    expect(browse).toHaveBeenLastCalledWith("mangalib", "", 1, {
      sortBy: "rating_score",
      sortType: "desc",
    })
  );
});

it("refreshes the current catalog query from the sort bar", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  mangaCatalogFilters.set({ tags: ["304"] });
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  const calls = browse.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Обновить" }));

  await waitFor(() => expect(browse.mock.calls.length).toBeGreaterThan(calls));
  expect(browse).toHaveBeenLastCalledWith("mangalib", "", 1, { tags: ["304"] });
});

it("picks a random manga from the toolbar with the current filters", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  mangaCatalogFilters.set({ tags: ["304"] });
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  fireEvent.click(screen.getByRole("button", { name: "Случайное" }));

  await waitFor(() =>
    expect(browse).toHaveBeenLastCalledWith("mangalib", "", 1, {
      tags: ["304"],
      sortBy: "random_order",
    })
  );
  expect(mangaDetail.get()).toEqual({ source: "mangalib", id: "one", title: "Sample manga" });
});

it("hides the random dice when the source cannot shuffle", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  capabilities.mockResolvedValueOnce({ ...fixture.capabilities, supportsRandom: false });
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  await screen.findByRole("region", { name: "Сортировка" });
  expect(screen.queryByRole("button", { name: "Случайное" })).toBeNull();
});

it("shows a readable message when the catalog source blocks the request", async () => {
  browse.mockRejectedValue({ code: "Blocked", message: { code: "Blocked" } });
  renderCatalog();

  expect(await screen.findByText("Источник ограничил доступ.")).toBeTruthy();
  expect(screen.queryByText(/\[object Object\]/)).toBeNull();
});

it("picks a random manga from the dialog using the draft filters", async () => {
  browse.mockResolvedValue(fixture.page("one", false));
  renderCatalog();

  await screen.findByRole("region", { name: "MangaLib" });
  fireEvent.click(await screen.findByRole("button", { name: "Фильтры" }));

  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("checkbox", { name: "Завершён" }));
  fireEvent.click(dialog.getByRole("button", { name: "Случайное" }));

  await waitFor(() =>
    expect(browse).toHaveBeenLastCalledWith("mangalib", "", 1, {
      statuses: ["1"],
      sortBy: "random_order",
    })
  );
});
