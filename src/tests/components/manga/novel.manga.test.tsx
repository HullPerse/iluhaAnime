import * as opener from "@tauri-apps/plugin-opener";
import userEvent from "@testing-library/user-event";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import * as mangaApi from "@/api/manga.api";
import { DEFAULT_SETTINGS } from "@/config/settings/settingsDefaults.config";
import { novelAnchor, restoreNovelAnchor } from "@/hooks/manga/reader/novelProgress.hook";
import NovelPreferences, {
  NovelAppearance,
  novelSurround,
} from "@/routes/components/manga/novel/appearance.novel";
import NovelText from "@/routes/components/manga/novel/content.novel";
import {
  migrateSettingsData,
  patchSettings,
  SETTINGS_SCHEMA_VERSION,
  settingsAtoms,
} from "@/store/settings.store";

const initial = settingsAtoms.novelReader.get();
const initialSettingsStyle = settingsAtoms.readerSettingsStyle.get();
const initialMangaRadius = settingsAtoms.mangaReaderPageRadius.get();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  patchSettings({
    novelReader: initial,
    readerSettingsStyle: initialSettingsStyle,
    mangaReaderPageRadius: initialMangaRadius,
  });
});

it("restores novel defaults from the header and keeps manga page preferences", () => {
  patchSettings({
    readerSettingsStyle: "standard",
    novelReader: {
      ...initial,
      theme: "graphite",
      size: 28,
      pageRadius: 20,
      pageGap: 32,
      imageBrightness: 75,
    },
    mangaReaderPageRadius: 14,
  });
  const close = vi.fn();
  render(
    <NovelPreferences
      actions={null}
      autoRunning={false}
      illustrated={false}
      onAutoToggle={vi.fn()}
      onClose={close}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "Вернуть настройки читалки по умолчанию" }));

  expect(settingsAtoms.novelReader.get()).toEqual(DEFAULT_SETTINGS.novelReader);
  expect(settingsAtoms.mangaReaderPageRadius.get()).toBe(14);
  expect(close).not.toHaveBeenCalled();
});

it("changes the page preset independently of the surrounding background and manga reader", async () => {
  const manga = settingsAtoms.mangaReaderBackground.get();
  render(
    <>
      <NovelAppearance section="page" />
      <NovelAppearance section="background" />
    </>
  );
  const background = screen.getByRole("combobox", { name: "Фон вокруг страницы" });
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Тёмная" }));
  await waitFor(() => expect(settingsAtoms.novelReader.get().theme).toBe("dark"));
  expect(settingsAtoms.novelReader.get().background).toBe(initial.background);
  await user.click(background);
  await user.click(await screen.findByRole("option", { name: "Светлый" }));
  expect(settingsAtoms.novelReader.get()).toMatchObject({ theme: "dark", background: "paper" });
  expect(settingsAtoms.mangaReaderBackground.get()).toBe(manga);
});

it("renders chapter structure without interpreting source text as markup", () => {
  const { container } = render(
    <NovelText
      manifest={null}
      blocks={[
        { kind: "heading", children: [{ kind: "text", text: "Heading" }] },
        {
          kind: "paragraph",
          children: [{ kind: "italic", children: [{ kind: "text", text: "Emphasis" }] }],
        },
        {
          kind: "orderedList",
          children: [{ kind: "listItem", children: [{ kind: "text", text: "<img src=x>" }] }],
        },
      ]}
    />
  );
  expect(screen.getByRole("heading", { name: "Heading" }).tagName).toBe("H2");
  expect(screen.getByText("Emphasis").tagName).toBe("EM");
  expect(within(screen.getByRole("list")).getByRole("listitem").textContent).toBe("<img src=x>");
  expect(container.querySelector("img")).toBeNull();
});

it("follows the current novel page palette when using a matching background", async () => {
  const manga = settingsAtoms.mangaReaderBackground.get();
  render(
    <>
      <NovelAppearance section="page" />
      <NovelAppearance section="background" />
    </>
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: "Фон вокруг страницы" }));
  await user.click(await screen.findByRole("option", { name: "Как у страницы" }));
  await user.click(screen.getByRole("button", { name: "Графит" }));

  const saved = settingsAtoms.novelReader.get();
  expect(saved.background).toBe("page");
  expect(novelSurround(saved)).toEqual({ backgroundColor: "#141414", color: "#ddd" });
  expect(migrateSettingsData({ novelReader: saved }, SETTINGS_SCHEMA_VERSION).novelReader).toEqual(
    saved
  );
  expect(settingsAtoms.mangaReaderBackground.get()).toBe(manga);
});

it("uses the graphite palette and accepts it when restoring reader settings", async () => {
  const { container } = render(
    <>
      <NovelAppearance section="page" />
      <NovelText manifest={null} blocks={[{ kind: "text", text: "Sample" }]} />
    </>
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Графит" }));

  const saved = settingsAtoms.novelReader.get();
  const page = container.querySelector<HTMLElement>("[data-novel-text-page]");
  expect(saved.theme).toBe("graphite");
  expect(page?.style.backgroundColor).toBe("rgb(20, 20, 20)");
  expect(page?.style.color).toBe("rgb(221, 221, 221)");
  expect(migrateSettingsData({ novelReader: saved }, SETTINGS_SCHEMA_VERSION).novelReader).toEqual(
    saved
  );
});

it("previews and applies novel typography through the same page style", async () => {
  const { container } = render(
    <>
      <NovelAppearance section="text" />
      <NovelText manifest={null} blocks={[{ kind: "text", text: "Sample" }]} />
    </>
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Arial" }));
  await user.click(screen.getByRole("button", { name: "Жирная" }));
  await user.click(screen.getByRole("checkbox", { name: "Отступ первой строки" }));
  fireEvent.keyDown(screen.getByRole("slider", { name: "Расстояние между буквами" }), {
    key: "End",
  });

  const preview = screen.getByRole("region", { name: "Образец текста" });
  const page = container.querySelector<HTMLElement>("[data-novel-text-page]");

  for (const element of [preview, page]) {
    expect(element?.style.fontFamily).toBe("Arial, sans-serif");
    expect(element?.style.fontWeight).toBe("700");
    expect(element?.style.letterSpacing).toBe("2px");
    expect(element?.style.getPropertyValue("--novel-indent")).toBe("1.5em");
  }
});

it("restores the same paragraph after reflow and a new preceding paragraph", () => {
  const viewport = document.createElement("div");
  Object.defineProperties(viewport, {
    scrollHeight: { value: 1000 },
    clientHeight: { value: 200 },
  });
  const rectangle = (top: number, height: number) => new DOMRect(0, top, 400, height);
  viewport.getBoundingClientRect = () => rectangle(0, 200);
  let paragraphHeight = 100;
  const paragraph = (text: string) => {
    const node = document.createElement("div");
    node.dataset.novelBlock = "";
    node.textContent = text;
    node.getBoundingClientRect = () =>
      rectangle(
        [...viewport.children].indexOf(node) * paragraphHeight - viewport.scrollTop,
        paragraphHeight
      );

    return node;
  };

  viewport.append(paragraph("First"), paragraph("Reading here"), paragraph("Last"));
  viewport.scrollTop = 142;
  const saved = novelAnchor(viewport);
  expect(saved).toMatchObject({ block: 1, offset: 0.5 });

  if (!saved) throw new Error("Missing anchor");
  paragraphHeight = 140;
  viewport.prepend(paragraph("New introduction"));
  restoreNovelAnchor(viewport, saved);
  expect(viewport.scrollTop).toBe(342);
});

it("keeps the illustration anchor when its loading message changes", () => {
  const viewport = document.createElement("div");
  viewport.innerHTML = '<div data-novel-block><span data-novel-illustration-page="1"></span></div>';
  const illustration = viewport.querySelector("[data-novel-illustration-page]");

  if (!illustration) throw new Error("Missing illustration");
  const before = novelAnchor(viewport);
  illustration.textContent = "Illustration unavailable";
  expect(novelAnchor(viewport)?.fingerprint).toBe(before?.fingerprint);
});

class VisibleIllustrationObserver {
  private readonly callback: (entries: { isIntersecting: boolean }[]) => void;

  constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
    this.callback = callback;
  }

  observe() {
    this.callback([{ isIntersecting: true }]);
  }

  disconnect() {}
}

it("sends the reader to the same chapter when the illustration server refuses the request", async () => {
  vi.stubGlobal("IntersectionObserver", VisibleIllustrationObserver);
  const fetchImage = vi.spyOn(mangaApi, "fetchNovelImage").mockRejectedValue({ code: "Blocked" });
  const openSource = vi.fn();
  const refreshManifest = vi.fn();
  render(
    <NovelText
      manifest="chapter-manifest"
      imageActions={{ openSource, refreshManifest }}
      blocks={[{ kind: "image", image: 0 }]}
    />
  );

  const status = await screen.findByRole("status");
  expect(status.textContent).toContain("RanobeLib");
  fireEvent.click(screen.getByRole("button", { name: /RanobeLib/ }));
  expect(openSource).toHaveBeenCalledOnce();
  expect(fetchImage).toHaveBeenCalledWith("chapter-manifest", 0);
  expect(refreshManifest).not.toHaveBeenCalled();
});

it("refreshes an expired manifest before retrying an illustration", async () => {
  vi.stubGlobal("IntersectionObserver", VisibleIllustrationObserver);
  const fetchImage = vi
    .spyOn(mangaApi, "fetchNovelImage")
    .mockRejectedValueOnce({ code: "ExpiredPages" })
    .mockRejectedValueOnce({ code: "Blocked" });
  const refreshManifest = vi.fn().mockResolvedValue(undefined);
  render(
    <NovelText
      manifest="chapter-manifest"
      imageActions={{ openSource: vi.fn(), refreshManifest }}
      blocks={[{ kind: "image", image: 0 }]}
    />
  );

  const retry = await screen.findByRole("button", { name: /Повторить/ });
  fireEvent.click(retry);
  await screen.findByText(/RanobeLib отклонил загрузку/);
  expect(refreshManifest).toHaveBeenCalledOnce();
  expect(fetchImage).toHaveBeenCalledTimes(2);
});

it("opens the direct provider file in the browser from the failed illustration page", async () => {
  vi.stubGlobal("IntersectionObserver", VisibleIllustrationObserver);
  vi.spyOn(mangaApi, "fetchNovelImage").mockRejectedValue({ code: "ImageLimitExceeded" });
  const openUrl = vi.spyOn(opener, "openUrl").mockResolvedValue(undefined);
  const file = "https://ranobelib.me/uploads/ranobe/book/chapters/12/image.jpg";
  patchSettings({ novelReader: { ...initial, pageRadius: 16 } });
  const { container } = render(
    <NovelText
      manifest="chapter-manifest"
      blocks={[{ kind: "image", image: 0, image_url: file }]}
    />
  );
  const button = await screen.findByRole("button", { name: "Открыть картинку" });
  expect(screen.getByRole("status").textContent).toContain(
    "Иллюстрация превышает допустимый размер файла или разрешение"
  );
  expect(container.querySelector("[data-novel-illustration-page]")?.contains(button)).toBe(true);
  expect(
    container.querySelector<HTMLElement>("[data-novel-illustration-error]")?.style.borderRadius
  ).toBe("16px");
  expect(openUrl).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(openUrl).toHaveBeenCalledExactlyOnceWith(file);
});

it("renders an illustration between two separate text pages in chapter order", async () => {
  vi.stubGlobal("IntersectionObserver", VisibleIllustrationObserver);
  vi.spyOn(mangaApi, "fetchNovelImage").mockRejectedValue({ code: "Blocked" });
  const { container } = render(
    <NovelText
      manifest="chapter-manifest"
      title="Chapter"
      blocks={[
        {
          kind: "paragraph",
          children: [
            { kind: "text", text: "Before" },
            { kind: "image", image: 0 },
            { kind: "text", text: "After" },
          ],
        },
      ]}
    />
  );
  const [before, illustration, after] = container.children;
  expect(before?.tagName).toBe("ARTICLE");
  expect(before?.textContent).toBe("ChapterBefore");
  expect(illustration?.querySelector("[data-novel-illustration-page]")).not.toBeNull();
  expect(after?.tagName).toBe("ARTICLE");
  expect(after?.textContent).toBe("After");
  await screen.findByText("Иллюстрация недоступна");
});

it("renders an available illustration with the shared manga image menu", async () => {
  vi.stubGlobal("IntersectionObserver", VisibleIllustrationObserver);
  const bytes = new Blob(["jpeg fixture"], { type: "image/jpeg" });
  vi.spyOn(mangaApi, "fetchNovelImage").mockResolvedValue(bytes);
  const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:illustration");
  patchSettings({ novelReader: { ...initial, imageBrightness: 75 } });
  render(
    <NovelText
      manifest="chapter-manifest"
      blocks={[{ kind: "image", image: 0, text: "Chapter illustration" }]}
    />
  );
  const image = await screen.findByRole("img", { name: "Chapter illustration" });
  expect(image.getAttribute("src")).toBe("blob:illustration");
  expect(image.style.filter).toBe("brightness(75%)");
  expect(createUrl).toHaveBeenCalledWith(bytes);
  fireEvent.contextMenu(image);
  expect(await screen.findAllByRole("menuitem")).toHaveLength(3);
});
