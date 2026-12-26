import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import SettingsNotifications from "@/routes/components/settings/notifications.settings";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const mocks = vi.hoisted(() => ({
  getMangaLibrary: vi.fn(),
  checkAuth: vi.fn(),
  getLists: vi.fn(),
}));

vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  getMangaLibrary: mocks.getMangaLibrary,
}));

vi.mock("@/api/anilist.api", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/api/anilist.api")>();

  return {
    ...original,
    anilistApi: {
      ...original.anilistApi,
      checkAuth: mocks.checkAuth,
      getLists: mocks.getLists,
    },
  };
});

const initialNotifyStatuses = settingsAtoms.mangaNotifyStatuses.get();

beforeEach(() => {
  patchSettings({ language: "ru", mangaNotifyStatuses: ["reading"] });
  mocks.getMangaLibrary.mockResolvedValue({
    items: [],
    statuses: [
      { id: "reading", label: "Читаю", color: "highlight" },
      { id: "on_hold", label: "Пауза", color: "warning" },
    ],
  });
  mocks.checkAuth.mockResolvedValue({ id: 1 });
  mocks.getLists.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  patchSettings({ mangaNotifyStatuses: initialNotifyStatuses });
});

it("toggles the new-chapter notification statuses", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsNotifications />
    </QueryClientProvider>
  );

  expect(screen.getByText("Уведомлять о новых главах в статусах")).toBeDefined();
  const reading = await screen.findByRole("checkbox", { name: "Читаю" });
  const paused = screen.getByRole("checkbox", { name: "Пауза" });

  fireEvent.click(paused);
  expect(settingsAtoms.mangaNotifyStatuses.get()).toEqual(["reading", "on_hold"]);

  fireEvent.click(reading);
  expect(settingsAtoms.mangaNotifyStatuses.get()).toEqual(["on_hold"]);
});
