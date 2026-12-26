import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import MangaLibrary from "@/routes/components/manga/library/view.library";
import { mangaLibraryStatus } from "@/store/manga.store";

const mocks = vi.hoisted(() => ({
  getMangaLibrary: vi.fn(),
  refreshMangaChapters: vi.fn(),
}));

vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaLibrary: mocks.getMangaLibrary,
  refreshMangaChapters: mocks.refreshMangaChapters,
}));

const statuses = [
  { id: "reading", label: "Читаю", color: "highlight" },
  { id: "on_hold", label: "Пауза", color: "warning" },
];

const item = (title: string, status: string) => ({
  id: title,
  mangaId: title,
  title,
  source: "mangadex",
  cover: null,
  rating: "safe",
  status,
  unread: 0,
  read: 0,
  updatedAt: 0,
  lastReadAt: 0,
});

const renderLibrary = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MangaLibrary />
    </QueryClientProvider>
  );

beforeEach(() => {
  act(() => mangaLibraryStatus.set(""));
  mocks.getMangaLibrary.mockResolvedValue({
    items: [item("Alpha", "reading"), item("Beta", "reading")],
    statuses,
  });
  mocks.refreshMangaChapters.mockReset();
  mocks.refreshMangaChapters.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  act(() => mangaLibraryStatus.set(""));
});

it("enables the refresh button for the selected status with titles", async () => {
  renderLibrary();
  const refresh = (await screen.findByRole("button", {
    name: "Обновить список",
  })) as HTMLButtonElement;
  await waitFor(() => expect(refresh.disabled).toBe(false));
});

it("disables the refresh button when the selected status has no titles", async () => {
  act(() => mangaLibraryStatus.set("on_hold"));
  renderLibrary();
  const refresh = (await screen.findByRole("button", {
    name: "Обновить список",
  })) as HTMLButtonElement;
  await waitFor(() => expect(refresh.disabled).toBe(true));
});

it("shows the refresh progress and cancels the run", async () => {
  let finish: () => void = () => {};

  mocks.refreshMangaChapters.mockImplementation(
    () =>
      new Promise<Record<string, never>>((resolve) => {
        finish = () => resolve({});
      })
  );
  renderLibrary();
  const refresh = (await screen.findByRole("button", {
    name: "Обновить список",
  })) as HTMLButtonElement;
  await waitFor(() => expect(refresh.disabled).toBe(false));

  fireEvent.click(refresh);

  expect(await screen.findByText("0 из 2")).toBeDefined();
  expect(screen.getByRole("status").textContent).toContain("Обновление: Все");
  expect(refresh.disabled).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Отмена" }));

  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  expect(refresh.disabled).toBe(true);

  finish();

  await waitFor(() => expect(refresh.disabled).toBe(false));
});
