import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { DEFAULT_SETTINGS } from "@/config/settings/settings.defaults.config";
import { IpcError } from "@/lib/core/system/ipc.error.utils";
import MangaReader from "@/routes/components/manga/reader/view.reader";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const fetchPage = vi.hoisted(() => vi.fn(async () => new Blob(["page"])));
const openChapter = vi.hoisted(() => vi.fn(async () => ({ key: "manifest", count: 3 })));
const checkAsuraSession = vi.hoisted(() => vi.fn(async () => false));
const initialPageRadius = settingsAtoms.mangaReaderPageRadius.get();
const initialSettingsStyle = settingsAtoms.readerSettingsStyle.get();
vi.mock("@/api/manga.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/manga.api")>()),
  openMangaChapter: openChapter,
  fetchMangaPage: fetchPage,
  asuraMyCheckSession: checkAsuraSession,
}));
vi.mock("@/hooks/manga/reader/progress.hook", () => ({
  useReaderProgress: () => ({ ready: true, failed: false, save() {} }),
}));

afterEach(() => {
  cleanup();
  patchSettings({
    mangaReaderPageRadius: initialPageRadius,
    readerSettingsStyle: initialSettingsStyle,
  });
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  vi.restoreAllMocks();
});

it("prompts for AsuraScans (my) login instead of a generic page failure", async () => {
  openChapter.mockRejectedValueOnce(new IpcError("AuthRequired", "AuthRequired"));
  checkAsuraSession.mockResolvedValue(false);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <MangaReader
        chapter={{
          source: "asurascansmy",
          mangaId: "overgeared",
          chapterId: "045de416-50eb-4a1d-936d-516a88f74b4e",
          number: "1",
          volume: null,
          branch: null,
        }}
        title="Overgeared"
        hit={{
          id: "overgeared",
          title: "Overgeared",
          cover: null,
          suggestive: false,
          rating: "safe",
          aliases: [],
          externalIds: { anilist: null, mal: null },
        }}
        chapters={[]}
        onJump={vi.fn()}
        chapterKey="1"
        previousKeys={[]}
        previous={undefined}
        next={undefined}
        nextChapter={undefined}
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  );

  expect(
    await screen.findByText("Для чтения глав войдите в аккаунт AsuraScans (my)."),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Войти" })).toBeTruthy();
  expect(screen.queryByText("Не удалось загрузить страницу.")).toBeNull();
});

it.each(["standard", "modern"] satisfies readonly ("standard" | "modern")[])(
  "preserves the loaded page with %s reader settings",
  async (readerSettingsStyle) => {
    openChapter.mockClear().mockRejectedValueOnce(new IpcError("Network", "Network"));
    patchSettings({ readerSettingsStyle, mangaReaderPageRadius: 16 });
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    });
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:page");
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    const navigate = vi.fn();
    const reader = render(
      <QueryClientProvider client={client}>
        <MangaReader
          chapter={{
            source: "mangalib",
            mangaId: "title",
            chapterId: "chapter",
            number: "1",
            volume: null,
            branch: null,
          }}
          title="Test manga"
          onHistory={navigate}
          hit={{
            id: "title",
            title: "Test manga",
            cover: null,
            suggestive: false,
            rating: "",
            aliases: [],
            externalIds: { anilist: null, mal: null },
          }}
          chapters={[]}
          onJump={vi.fn()}
          chapterKey="1"
          previousKeys={[]}
          previous={undefined}
          next={undefined}
          nextChapter={undefined}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    const page = await screen.findByRole("img", { name: "Страница 1" });
    expect(openChapter).toHaveBeenCalledTimes(2);
    const settings = screen.getByRole("button", { name: "Настройки" });
    fireEvent.click(settings);
    expect(settings.getAttribute("aria-expanded")).toBe("true");
    expect(reader.container.querySelector("[data-manga-image='0']")).toBe(page);
    const preferences = screen.getByRole(
      readerSettingsStyle === "modern" ? "dialog" : "complementary",
      {
        name: "Настройки",
      },
    );
    expect(screen.queryByRole("img", { name: "Страница 1" })).toBe(
      readerSettingsStyle === "modern" ? null : page,
    );
    const close = within(preferences).getByRole("button", { name: "Закрыть" });
    const reset = within(preferences).getByRole("button", {
      name: "Вернуть настройки читалки по умолчанию",
    });
    expect(reset.nextElementSibling).toBe(close);
    fireEvent.click(reset);
    expect(settingsAtoms.mangaReaderPageRadius.get()).toBe(DEFAULT_SETTINGS.mangaReaderPageRadius);
    expect(settings.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(close);
    expect(settings.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("img", { name: "Страница 1" })).toBe(page);
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(revokeUrl).not.toHaveBeenCalled();
    act(() => patchSettings({ mangaReaderPageRadius: 24 }));
    expect(page.style.borderRadius).toBe("24px");
    expect(screen.getByRole("img", { name: "Страница 1" })).toBe(page);
    const dialog = screen.getByRole("dialog");
    fireEvent.mouseDown(dialog, { button: 3 });
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.mouseUp(dialog, { button: 3 });
    fireEvent.keyDown(dialog, { code: "ArrowRight", key: "ArrowRight", shiftKey: true });
    expect(navigate.mock.calls).toEqual([[-1], [1]]);
    reader.unmount();
    expect(revokeUrl).toHaveBeenCalledExactlyOnceWith("blob:page");
  },
);
