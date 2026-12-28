import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import { clickTabByAnyOf, invokeRetryOnBusy, sleep, TAB, waitForReady } from "../cdp";
import type { Scenario } from "../harness";

const SETTINGS_KEY = "iluha.v1.settings";
const SETTINGS_SCHEMA_VER = 63;

const NAV_LABELS = ["Библиотека", "Каталог", "Поиск", "История", "Источники"];

async function enableMangaTab(
  page: Page,
  backgroundRefresh: boolean,
  readerSettingsStyle: "standard" | "modern" = "modern",
): Promise<void> {
  await page.evaluate(
    ({ key, sv, backgroundRefresh, readerSettingsStyle }) => {
      const raw = localStorage.getItem(key);
      const envelope =
        raw === null
          ? { f: 1, store: "settings", sv, ts: Date.now(), data: {} }
          : (JSON.parse(raw) as {
              f: number;
              store: string;
              sv: number;
              ts?: number;
              data: Record<string, unknown>;
            });
      envelope.data = {
        ...envelope.data,
        mangaTabEnabled: true,
        readerSettingsStyle,
        ...(backgroundRefresh ? { mangaBackgroundRefresh: true } : {}),
      };
      localStorage.setItem(key, JSON.stringify(envelope));
    },
    { key: SETTINGS_KEY, sv: SETTINGS_SCHEMA_VER, backgroundRefresh, readerSettingsStyle },
  );
  await page.reload();
  await waitForReady(page);
}

async function expectVisible(page: Page, text: string, timeout = 15_000): Promise<void> {
  await page.locator(`text=${text}`).first().waitFor({ timeout });
}

async function commandInvokes(page: Page, command: string): Promise<number> {
  return page.evaluate((name) => {
    const read = (
      window as unknown as {
        __iluhaTransportStats?: () => { command: string; invokes: number }[];
      }
    ).__iluhaTransportStats;

    return read?.().find((stat) => stat.command === name)?.invokes ?? 0;
  }, command);
}

async function commandCacheHits(page: Page, command: string): Promise<number> {
  return page.evaluate((name) => {
    const read = (
      window as unknown as {
        __iluhaTransportStats?: () => { command: string; cacheHits: number }[];
      }
    ).__iluhaTransportStats;

    return read?.().find((stat) => stat.command === name)?.cacheHits ?? 0;
  }, command);
}

interface StripMeasurement {
  index: number;
  offset: number;
  scrollTop: number;
  scrollHeight: number;
}

async function measureStrip(page: Page): Promise<StripMeasurement> {
  return page.evaluate(() => {
    const strip = document.querySelector<HTMLElement>("[data-manga-strip]");

    if (!strip) throw new Error("the manga strip is not mounted");
    const probe = strip.getBoundingClientRect().top + 4;
    const visible = [...strip.querySelectorAll<HTMLElement>("[data-index]")].find(
      (item) => item.getBoundingClientRect().bottom > probe,
    );

    if (!visible) throw new Error("the manga strip has no measured pages");

    return {
      index: Number(visible.dataset.index),
      offset: Math.round(Math.max(0, probe - visible.getBoundingClientRect().top)),
      scrollTop: Math.round(strip.scrollTop),
      scrollHeight: Math.round(strip.scrollHeight),
    };
  });
}

async function waitForStripIndex(
  page: Page,
  index: number,
  timeout = 10_000,
): Promise<StripMeasurement> {
  const deadline = Date.now() + timeout;
  let last = await measureStrip(page);

  while (Date.now() < deadline) {
    if (last.index === index) return last;
    await sleep(100);
    last = await measureStrip(page);
  }

  throw new Error(`the strip stayed on page ${last.index + 1}, expected page ${index + 1}`);
}

async function waitForStripSettled(page: Page, timeout = 5_000): Promise<StripMeasurement> {
  let last = await measureStrip(page);
  let stable = 0;
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    await sleep(100);
    const next = await measureStrip(page);

    if (next.index === last.index && Math.abs(next.scrollTop - last.scrollTop) <= 1) stable += 1;
    else stable = 0;

    if (stable >= 3) return next;
    last = next;
  }

  return last;
}

export const manga: Scenario = {
  name: "manga",
  async run({ page, step, skip, outDir }) {
    await logicPart8({ step, page });

    await step("search returns results from both native sources", async () => {
      await page
        .getByRole("navigation", { name: "Манга" })
        .getByRole("button", { name: "Поиск" })
        .click();
      const search = page.getByLabel("Название манги");

      if (await page.getByRole("checkbox", { name: "Показывать 18+" }).count()) {
        throw new Error("adult visibility control remained in catalog search");
      }

      await search.fill("One Pie");
      await page
        .getByRole("option", { name: /One Piece|Ван Пис/i })
        .first()
        .waitFor({
          timeout: 15_000,
        });
      await search.press("ArrowDown");
      await search.press("Enter");

      if ((await search.inputValue()) === "One Pie") {
        throw new Error("keyboard selection did not apply autocomplete");
      }

      await search.fill("One Piece");
      await page.getByRole("button", { name: "Найти", exact: true }).click();
      await page
        .getByRole("region", { name: "MangaLib" })
        .getByText("Ван Пис", { exact: true })
        .first()
        .waitFor({ timeout: 25_000 });
      await page
        .getByRole("region", { name: "MangaDex" })
        .getByRole("listitem")
        .first()
        .waitFor({ timeout: 25_000 });
      const libCards = page.getByRole("region", { name: "MangaLib" }).getByRole("listitem");

      if (process.env.E2E_MEASURE_SKIP_COVER_DECODE === "1") {
        console.log("[manga] cover decode skipped for IPC measurement");
      } else {
        for (let index = 0; index < 4; index += 1) {
          const card = libCards.nth(index);
          await card.scrollIntoViewIfNeeded();
          await card.locator("img").evaluate(
            async (image) => {
              if (!(image instanceof HTMLImageElement)) {
                throw new TypeError("Expected a cover image");
              }
              await image.decode();

              if (image.naturalWidth < 300) {
                throw new Error(`MangaLib cover is only ${image.naturalWidth}px wide`);
              }
            },
            undefined,
            { timeout: 20_000 },
          );
        }
      }
    });

    await step("catalog groups preview results and pages a single source", async () => {
      const lib = page.getByRole("region", { name: "MangaLib" });
      const dex = page.getByRole("region", { name: "MangaDex" });
      const cards = lib.getByRole("listitem");

      if ((await cards.count()) !== 8) throw new Error("expected an eight-title preview");
      await lib.getByRole("button", { name: "Показать все" }).click();
      await dex.waitFor({ state: "hidden" });
      await cards.nth(8).waitFor();
      await lib.getByRole("button", { name: "Следующая страница" }).click();
      await lib.getByText("Страница 2", { exact: true }).waitFor();
      await lib.getByRole("button", { name: "Предыдущая страница" }).click();
      await lib.getByText("Страница 1", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Все источники", exact: true }).click();
      await dex.waitFor();
    });

    await logicPart5({ step, page });

    await logicPart11({ step, page, skip, outDir });
  },
};

export const novel: Scenario = {
  name: "novel",
  async run({ page, step, outDir }) {
    await logicPart9({ step, page });
    await step("RanobeLib reads, styles and resumes a text chapter", async () => {
      const { details, reader, dialog, activeBlock, restoreReads } = await logicPart10({
        page,
        outDir,
      });

      if (restoreReads === 0) {
        await page.waitForFunction(() => {
          const stats = (
            window as unknown as {
              __iluhaTransportStats?: () => { command: string; invokes: number }[];
            }
          ).__iluhaTransportStats?.();

          return (stats?.find((row) => row.command === "manga_novel_position")?.invokes ?? 0) > 0;
        });
      }

      await reader.focus();
      await page.keyboard.press("ArrowDown");
      await page.waitForFunction(() => {
        const viewport = document.querySelector<HTMLElement>('[aria-label="Текст главы"]');

        return (viewport?.scrollTop ?? 0) > 0;
      });

      const baseline = await commandInvokes(page, "manga_novel_position");
      await reader.evaluate((element) => {
        element.scrollTo({
          top: (element.scrollHeight - element.clientHeight) * 0.6,
          behavior: "instant",
        });
      });
      const expected = await reader.evaluate(activeBlock);

      if (expected < 2) throw new Error("Novel viewport did not move to a later paragraph");
      await page.waitForFunction((baseline) => {
        const stats = (
          window as unknown as {
            __iluhaTransportStats?: () => { command: string; invokes: number }[];
          }
        ).__iluhaTransportStats?.();

        return (
          (stats?.find((row) => row.command === "manga_novel_position")?.invokes ?? 0) > baseline
        );
      }, baseline);

      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await details.getByRole("button", { name: "Продолжить чтение" }).waitFor();
      await details.getByRole("button", { name: "Закрыть" }).click();
      await page.reload();
      await waitForReady(page);
      await page
        .getByRole("navigation", { name: "Манга" })
        .getByRole("button", { name: "История", exact: true })
        .click();
      await page
        .getByRole("button", { name: /Мать Ученья - Том 1, глава 1/ })
        .first()
        .click();
      await reader.locator("[data-novel-block] p").first().waitFor({ timeout: 30_000 });
      await page.waitForFunction((expected) => {
        const element = document.querySelector<HTMLElement>('[aria-label="Текст главы"]');

        if (!element) return false;
        const top = element.getBoundingClientRect().top + 8;

        return (
          [...element.querySelectorAll("[data-novel-block]")].findIndex(
            (block) => block.getBoundingClientRect().bottom > top,
          ) === expected
        );
      }, expected);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await details.getByRole("button", { name: "Закрыть" }).click();
    });
  },
};

async function logicPart1({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("reader loads a native page and turns it with the keyboard", async () => {
    const beforeFetch = await commandInvokes(page, "manga_page_fetch");
    const dialog = page.getByRole("dialog", { name: "Ван Пис" });
    await dialog.getByRole("combobox", { name: "Переводы", exact: true }).click();
    await page.getByRole("option", { name: /^RU - Неизвестный(?:\s|$)/ }).click();
    await dialog
      .getByRole("button", { name: /^Глава 0(?:\s|$)/ })
      .first()
      .click();
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    const first = reader.getByRole("img", { name: "Страница 1" });
    await first.waitFor({ timeout: 30_000 });
    await first.evaluate((element) => (element as HTMLImageElement).decode());

    if ((await commandInvokes(page, "manga_page_fetch")) <= beforeFetch) {
      throw new Error("the decoded reader page did not cross the manga_page_fetch IPC boundary");
    }

    if (process.env.E2E_MEASURE_PAGE_CACHE === "1") {
      const before = await commandCacheHits(page, "manga_page_fetch");
      await page.evaluate(async () => {
        const client = (
          window as unknown as {
            __iluhaQueryClient?: {
              getQueryCache: () => {
                findAll: (filters: {
                  queryKey: string[];
                  type: "active";
                }) => { queryKey: readonly unknown[] }[];
              };
              invalidateQueries: (filters: {
                queryKey: readonly unknown[];
                exact: boolean;
                refetchType: "active";
              }) => Promise<void>;
            };
          }
        ).__iluhaQueryClient;
        const pageQuery = client
          ?.getQueryCache()
          .findAll({ queryKey: ["manga", "page"], type: "active" })[0];

        if (!client || !pageQuery) throw new Error("no active manga page query");
        await client.invalidateQueries({
          queryKey: pageQuery.queryKey,
          exact: true,
          refetchType: "active",
        });
      });
      const deadline = Date.now() + 10_000;
      let after = before;

      while (Date.now() < deadline && after <= before) {
        await sleep(100);
        after = await commandCacheHits(page, "manga_page_fetch");
      }

      if (after <= before) {
        throw new Error("a repeated manga page did not report a disk cache hit");
      }
    }

    await reader.focus();
    await page.keyboard.press("ArrowLeft");
    const second = reader.getByRole("img", { name: "Страница 2" });
    await second.waitFor({ timeout: 30_000 });
    await second.evaluate((element) => (element as HTMLImageElement).decode());
  });

  await step("reader toolbar uses app chrome and auto-hides", async () => {
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    const toolbar = reader.locator("header[data-reader-chrome]").first();
    const settings = toolbar.getByRole("button", { name: "Настройки" });
    await page.mouse.move(12, 4);
    await toolbar.getByText("Глава 0", { exact: true }).waitFor();
    await toolbar.getByRole("button", { name: "Выбрать главу" }).waitFor();
    const image = reader.getByRole("img", { name: "Страница 2" });
    await image.hover();
    await page.waitForFunction(() => {
      const titlebar = document.querySelector("dialog[open] header[data-reader-chrome]");

      return titlebar && getComputedStyle(titlebar).opacity === "0";
    });
    await page.mouse.move(12, 4);
    await page.waitForFunction(() => {
      const titlebar = document.querySelector("dialog[open] header[data-reader-chrome]");

      return titlebar && getComputedStyle(titlebar).opacity === "1";
    });

    const height = await page.evaluate(() => window.innerHeight);
    await page.mouse.move(12, height - 4);
    await reader.getByText(/^2 \/ \d+$/).waitFor();
    await reader.getByRole("button", { name: "Переход к странице" }).click();
    const pages = reader.getByRole("group", { name: "Переход к странице" });
    const currentPage = pages.getByRole("button", { name: "Страница 2", exact: true });

    if ((await currentPage.getAttribute("aria-current")) !== "true") {
      throw new Error("page list did not mark the current page");
    }

    await page.keyboard.press("Escape");
    await pages.waitFor({ state: "hidden" });
    await page.mouse.move(12, 4);
    await settings.waitFor();
  });
}

async function logicPart2({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("a pasted chapter link reopens the translation", async () => {
    const [entry] = await invokeRetryOnBusy<
      { source: string; mangaId: string; chapterId: string }[]
    >(page, "manga_history_list", { nsfw: false });

    if (!entry) throw new Error("No recent chapter for the manga link");
    await page.evaluate((url) => {
      const clipboard = new DataTransfer();
      clipboard.setData("text", url);
      document.body.dispatchEvent(
        new ClipboardEvent("paste", { bubbles: true, clipboardData: clipboard }),
      );
    }, `iluhaanime://manga/${entry.source}/${entry.mangaId}/${entry.chapterId}`);
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    await reader.getByText("Глава 0", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    const dialog = page.getByRole("dialog", { name: "Ван Пис" });
    await dialog.getByRole("button", { name: "Закрыть" }).click();
  });

  await step("search marks only the saved copy from the matching source", async () => {
    const lib = page.getByRole("region", { name: "MangaLib" });
    const dex = page.getByRole("region", { name: "MangaDex" });
    const title = lib.getByRole("button", { name: "Ван Пис", exact: true });
    await title.getByTitle("Читаю", { exact: true }).waitFor();
    await dex.getByRole("article").first().waitFor();

    if (await dex.getByTitle("Читаю", { exact: true }).count()) {
      throw new Error("saved status leaked to a different source");
    }

    if ((await lib.getByTitle("Читаю", { exact: true }).count()) !== 1) {
      throw new Error("saved status leaked to a different title");
    }
  });

  await step("history clear keeps the saved title in the library", async () => {
    const nav = page.getByRole("navigation", { name: "Манга" });
    await nav.getByRole("button", { name: "История" }).click();
    const entry = page.getByRole("button", { name: /Ван Пис - Глава 0/ });
    await entry.waitFor();
    const clear = page.getByRole("button", { name: "Очистить историю" });
    await clear.click();
    await entry.waitFor({ state: "hidden" });

    if (await clear.isEnabled()) throw new Error("History clear remained enabled");
    await nav.getByRole("button", { name: "Библиотека" }).click();
    await page.getByRole("button", { name: "Ван Пис", exact: true }).waitFor();
  });

  await step("shelf card shows status, chapter progress and unread count", async () => {
    const card = page.getByRole("article").filter({
      has: page.getByRole("button", { name: "Ван Пис", exact: true }),
    });
    const title = card.getByRole("button", { name: "Ван Пис", exact: true });
    await title.getByTitle("Читаю", { exact: true }).waitFor();
    const bar = card.getByRole("progressbar", { name: /Прочитано глав/ });
    const unread =
      Number(await bar.getAttribute("aria-valuemax")) -
      Number(await bar.getAttribute("aria-valuenow"));
    const badge = card.locator(".cards-shelf-art").getByTitle(`Непрочитанных глав: ${unread}`);

    if (unread <= 0 || Number(await badge.textContent()) !== unread) {
      throw new Error("unread cover badge did not match chapter progress");
    }

    if (process.env.E2E_MEASURE_SKIP_COVER_DECODE !== "1") {
      await card.locator("img").evaluate((element) => (element as HTMLImageElement).decode());
    }
  });

  await step("library search filters titles and accepts keyboard suggestions", async () => {
    const search = page.getByLabel("Поиск в библиотеке");
    await search.fill("несуществующая манга");
    await page.getByRole("button", { name: "Ван Пис", exact: true }).waitFor({ state: "hidden" });
    await search.fill("Ван П");
    await page.getByRole("option", { name: /Ван Пис/ }).waitFor();
    await search.press("ArrowDown");
    await search.press("Enter");

    if ((await search.inputValue()) !== "Ван Пис") {
      throw new Error("library suggestion was not applied");
    }
    await page.getByRole("button", { name: "Ван Пис", exact: true }).waitFor();
    await search.fill("");
  });

  await step("library status row shows totals and filters saved titles", async () => {
    const statuses = page.getByRole("group", { name: "Статус", exact: true });
    const book = page.getByRole("button", { name: "Ван Пис", exact: true });
    await statuses.getByRole("button", { name: "Читаю (1)", exact: true }).click();
    await book.waitFor();
    await statuses.getByRole("button", { name: "Прочитано (0)", exact: true }).click();
    await book.waitFor({ state: "hidden" });
    await statuses.getByRole("button", { name: "Все (1)", exact: true }).click();
    await book.waitFor();
  });

  await step("saved books can be displayed as a list", async () => {
    const list = page.getByRole("button", { name: "Список", exact: true });
    await list.click();
    await page.getByRole("button", { name: "Карточки", exact: true }).waitFor();
    await page.getByRole("button", { name: "Ван Пис", exact: true }).waitFor();
  });
}

async function logicPart3({
  skip,
  step,
  page,
  outDir,
}: {
  skip: (name: string, reason: string) => Promise<void>;
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
  outDir: string;
}) {
  if (process.env.E2E_MEASURE_SKIP_STRIP_ANCHOR === "1") {
    await skip(
      "strip keeps its page when loaded heights change",
      "known virtualizer anchor flake; skipped for the IPC measurement run",
    );
  } else {
    await step("strip keeps its page when loaded heights change", async () => {
      const reader = page.getByRole("dialog", { name: "Читалка манги" });
      const settings = reader.getByRole("button", { name: "Настройки" });
      await settings.click();
      const panel = reader.getByRole("dialog", { name: "Настройки", exact: true });
      await panel.getByRole("button", { name: "Чтение", exact: true }).click();
      await panel.getByRole("button", { name: "Лента", exact: true }).click();
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });

      const indicator = reader.getByRole("button", { name: "Переход к странице" });
      const counter = (await indicator.textContent()) ?? "";
      const count = Number(/(\d+)\s*$/.exec(counter)?.[1] ?? 0);
      const target = Math.min(6, count - 1);

      if (count < 4 || target < 2) {
        console.log(`[manga strip anchor] skipped: chapter has ${count} pages`);

        return;
      }

      await indicator.click();
      const pages = reader.getByRole("group", { name: "Переход к странице" });
      await pages.getByRole("button", { name: `Страница ${target + 1}`, exact: true }).click();
      await waitForStripIndex(page, target);
      const before = await waitForStripSettled(page);
      const shrunk = await page.evaluate(
        (indices) => {
          const strip = document.querySelector<HTMLElement>("[data-manga-strip]");

          if (!strip) throw new Error("the manga strip is not mounted");
          const changed: number[] = [];

          for (const index of indices) {
            const image = strip.querySelector<HTMLImageElement>(`[data-index="${index}"] img`);

            if (!image) continue;
            image.style.height = "40px";
            image.style.objectFit = "none";
            changed.push(index);
          }

          return changed;
        },
        [target - 1, target - 2],
      );

      if (shrunk.length !== 2) {
        throw new Error(`the strip rendered only ${shrunk.length} of the pages above the target`);
      }

      await sleep(600);
      const afterShrink = await waitForStripIndex(page, target);
      await page.evaluate((indices) => {
        const strip = document.querySelector<HTMLElement>("[data-manga-strip]");

        if (!strip) throw new Error("the manga strip is not mounted");

        for (const index of indices) {
          const image = strip.querySelector<HTMLImageElement>(`[data-index="${index}"] img`);
          image?.style.removeProperty("height");
          image?.style.removeProperty("object-fit");
        }
      }, shrunk);
      await sleep(600);
      const afterRestore = await waitForStripIndex(page, target);

      if (Math.abs(afterRestore.scrollTop - before.scrollTop) > 2) {
        throw new Error(
          `restoring the page heights shifted the strip by ${afterRestore.scrollTop - before.scrollTop}px`,
        );
      }

      await reader.getByText(`${target + 1} / ${count}`, { exact: true }).waitFor();
      const artifact = {
        count,
        target,
        before,
        afterShrink,
        afterRestore,
        scrollDelta: afterRestore.scrollTop - before.scrollTop,
        heightDelta: afterShrink.scrollHeight - before.scrollHeight,
      };
      writeFileSync(join(outDir, "manga-strip-anchor.json"), JSON.stringify(artifact, null, 2));
      console.log("[manga strip anchor]", artifact);
    });
  }

  await step("return from the restored reader", async () => {
    const dialog = page.getByRole("dialog", { name: "Ван Пис" });
    await page.keyboard.press("Escape");
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    await page
      .getByRole("navigation", { name: "Манга" })
      .getByRole("button", { name: "Поиск", exact: true })
      .click();
  });

  await logicPart2({ step, page });
}

async function logicPart4({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("reader settings are visible and keyboard focus stays inside", async () => {
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    await reader.getByRole("button", { name: "Настройки" }).click();
    const panel = reader.getByRole("dialog", { name: "Настройки", exact: true });

    const bounds = await panel.boundingBox();
    const viewport = await reader.boundingBox();

    const condition =
      !bounds ||
      !viewport ||
      Math.abs(bounds.x + bounds.width / 2 - (viewport.x + viewport.width / 2)) > 3;

    if (condition) {
      throw new Error("reader settings were not centered");
    }

    const mode = reader.getByRole("button", { name: "Слева направо", exact: true });
    await mode.click();

    if ((await mode.getAttribute("aria-pressed")) !== "true") {
      throw new Error("reading mode did not change");
    }
    await panel.getByRole("button", { name: "Фон", exact: true }).press("Enter");
    const sepia = panel.getByRole("button", { name: "Сепия", exact: true });
    await sepia.click();

    if ((await sepia.getAttribute("aria-pressed")) !== "true") {
      throw new Error("background selection did not change");
    }

    const condition2 =
      (await reader.evaluate((element) => getComputedStyle(element).backgroundColor)) !==
      "rgb(237, 224, 200)";

    if (condition2) {
      throw new Error("the reading canvas did not turn sepia");
    }

    await page.keyboard.press("Tab");

    if (!(await reader.evaluate((element) => element.contains(document.activeElement)))) {
      throw new Error("focus escaped the fullscreen reader");
    }
  });

  await step("reader frames render", async () => {
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    const panel = reader.getByRole("dialog", { name: "Настройки", exact: true });
    await panel.getByRole("button", { name: "Страница", exact: true }).click();
    await reader.getByRole("combobox", { name: "Рамка страницы" }).click();
    await page.getByRole("option", { name: "Окно Windows 95", exact: true }).click();
    const frame = reader.locator('[data-manga-page-frame="win95"]');
    await frame.waitFor();
    const pageImage = reader.locator('[data-manga-image="1"]');
    const [imageBounds, frameBounds] = await Promise.all([
      pageImage.boundingBox(),
      frame.boundingBox(),
    ]);

    const condition3 =
      !imageBounds || !frameBounds || Math.abs(imageBounds.width - frameBounds.width) > 2;

    if (condition3) {
      throw new Error("the frame did not match the visible page");
    }

    await page.waitForFunction((key) => {
      const raw = localStorage.getItem(key);

      if (!raw) return false;
      const { data } = JSON.parse(raw) as { data: Record<string, unknown> };

      return data.mangaReaderFrame === "win95";
    }, SETTINGS_KEY);
  });

  await step("return from the reader", async () => {
    const dialog = page.getByRole("dialog", { name: "Ван Пис" });
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    const panel = reader.getByRole("dialog", { name: "Настройки", exact: true });
    await page.mouse.move(200, 320);
    await page.mouse.move(12, 4);

    if (!(await panel.isVisible())) {
      await reader.getByRole("button", { name: "Настройки" }).click();
    }
    await panel.waitFor();
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    await reader.getByRole("button", { name: "Настройки" }).waitFor();
    await page.keyboard.press("Escape");
    await reader.waitFor({ state: "hidden" });
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Закрыть" }).click();
  });

  await step("history restores the reader and book mode displays a spread", async () => {
    const nav = page.getByRole("navigation", { name: "Манга" });
    await nav.getByRole("button", { name: "История" }).click();
    await page.getByRole("button", { name: /Ван Пис - Глава 0/ }).click();
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    await reader.getByRole("img", { name: "Страница 2" }).waitFor({ timeout: 30_000 });
    await reader.getByRole("button", { name: "Настройки" }).click();
    const panel = reader.getByRole("dialog", { name: "Настройки", exact: true });
    await panel.getByRole("button", { name: "Разворот", exact: true }).click();
    await reader.locator('[data-manga-image="2"]').waitFor();
    await reader.getByText(/^2-3 \/ \d+$/).waitFor();
    await page.keyboard.press("Escape");
  });
}

async function logicPart5({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("MangaLib details display chapter translations", async () => {
    const card = page
      .getByRole("region", { name: "MangaLib" })
      .getByRole("button", { name: "Ван Пис", exact: true })
      .first();
    await card.evaluate((button) => {
      performance.clearMeasures("manga.detail.open");
      performance.clearMeasures("manga.detail.ready");
      button.addEventListener(
        "click",
        () => {
          const start = performance.now();
          let opened = false;
          const sample = (now: number) => {
            const dialog = document.querySelector('[role="dialog"], dialog[open]');

            if (!opened && dialog && Number(getComputedStyle(dialog).opacity) > 0) {
              performance.measure("manga.detail.open", { start, end: now });
              opened = true;
            }

            if (opened && dialog?.querySelector("[data-chapter-scroll] li")) {
              performance.measure("manga.detail.ready", { start, end: now });
            } else if (now - start < 30_000) {
              requestAnimationFrame(sample);
            }
          };

          requestAnimationFrame(sample);
        },
        { once: true, capture: true },
      );
    });
    await card.click();
    const dialog = page.getByRole("dialog", { name: "Ван Пис" });
    await dialog
      .getByText(/^Глава \d+/)
      .first()
      .waitFor({ timeout: 30_000 });
    await dialog
      .getByRole("button", { name: /^Глава 0(?:\s|$)/ })
      .first()
      .waitFor();
    await dialog
      .locator('[data-role="author"]')
      .getByRole("button", { name: "Eiichiro Oda", exact: true })
      .waitFor();
    await dialog.getByText("Приключения", { exact: true }).waitFor();
    await page.waitForFunction(() =>
      ["manga.detail.open", "manga.detail.ready"].every(
        (name) => performance.getEntriesByName(name, "measure").length === 1,
      ),
    );
    const timings = await page.evaluate(() => {
      return performance
        .getEntriesByType("measure")
        .filter((entry) => entry.name.startsWith("manga.detail."))
        .map(({ name, duration }) => [name, Math.round(duration)]);
    });

    if (timings.length !== 2) throw new Error("Expected both manga detail timings");
    console.log("[manga detail timings, ms]", timings);
  });

  await step("save a copy in the local library", async () => {
    const dialog = page.getByRole("dialog", { name: "Ван Пис" });
    const status = dialog.getByRole("combobox", { name: "Статус", exact: true });
    await status.click();
    await page.getByRole("option", { name: "Читаю", exact: true }).click();
    await dialog.getByRole("button", { name: "В избранное", exact: true }).waitFor();
  });

  if (process.env.E2E_MEASURE_MANGA_REFRESH === "1") {
    await step("background refresh checks the saved library", async () => {
      const before = await commandInvokes(page, "manga_refresh_chapters");
      await page.evaluate(async () => {
        const client = (
          window as unknown as {
            __iluhaQueryClient?: {
              refetchQueries: (filters: { queryKey: string[] }) => Promise<void>;
            };
          }
        ).__iluhaQueryClient;

        if (!client) throw new Error("the query client is not exposed");
        await client.refetchQueries({ queryKey: ["manga", "backgroundRefresh"] });
      });
      const after = await commandInvokes(page, "manga_refresh_chapters");

      if (after <= before) {
        throw new Error("background refresh did not check the saved library");
      }
    });
  }

  await logicPart1({ step, page });

  await logicPart4({ step, page });
}

async function logicPart6({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("ReadManga and AsuraScans open real pages", async () => {
    const nav = page.getByRole("navigation", { name: "Манга" });
    await nav.getByRole("button", { name: "Источники" }).click();
    const catalogs = page.getByRole("region", { name: "Каталоги", exact: true });

    for (const name of ["ReadManga", "AsuraScans"]) {
      const toggle = catalogs.getByRole("checkbox", { name });

      if (!(await toggle.isChecked())) await toggle.click();
      await catalogs.locator(`[aria-label="${name}"][aria-checked="true"]`).waitFor();
    }

    await catalogs.getByRole("checkbox", { name: "AsuraScans (my)" }).waitFor();

    await nav.getByRole("button", { name: "Поиск", exact: true }).click();

    for (const { source, query, title, chapter, language } of [
      {
        source: "ReadManga",
        query: "Yotsuba",
        title: /Ёцуба и!/,
        chapter: /^Глава 1(?:\s|$)/,
        language: /^RU /,
      },
      {
        source: "AsuraScans",
        query: "Reincarnator",
        title: /^Reincarnator$/,
        chapter: /^Глава 0(?:\s|$)/,
        language: /^EN /,
      },
    ]) {
      await page.getByLabel("Название манги").fill(query);
      await page.getByRole("button", { name: "Найти", exact: true }).click();
      await page
        .getByRole("region", { name: source, exact: true })
        .getByRole("button", { name: title })
        .first()
        .click({ timeout: 30_000 });
      const details = page.getByRole("dialog", { name: title });
      const translations = details.getByRole("combobox", { name: "Переводы", exact: true });
      await translations.waitFor();

      if (!language.test((await translations.textContent()) ?? "")) {
        await translations.click();
        await page.getByRole("option", { name: language }).first().click();
      }

      await details.getByRole("button", { name: chapter }).first().click({ timeout: 30_000 });
      const reader = page.getByRole("dialog", { name: "Читалка манги" });
      const image = reader.getByRole("img", { name: "Страница 1" });
      await image.waitFor({ timeout: 30_000 });
      await image.evaluate((element) => (element as HTMLImageElement).decode());
      await page.keyboard.press("Escape");
      await details.getByRole("button", { name: "Закрыть" }).click();
    }
  });

  await step("SelfManga and MangaPill open real pages", async () => {
    const nav = page.getByRole("navigation", { name: "Манга" });
    await nav.getByRole("button", { name: "Источники" }).click();
    const catalogs = page.getByRole("region", { name: "Каталоги", exact: true });

    for (const name of ["SelfManga", "MangaPill"]) {
      const toggle = catalogs.getByRole("checkbox", { name });

      if (!(await toggle.isChecked())) await toggle.click();
      await catalogs.locator(`[aria-label="${name}"][aria-checked="true"]`).waitFor();
    }

    await nav.getByRole("button", { name: "Поиск", exact: true }).click();

    for (const { source, query, title, chapter } of [
      { source: "SelfManga", query: "АнимагИ", title: /^АнимагИ$/, chapter: /^Глава 1(?:\s|$)/ },
      {
        source: "MangaPill",
        query: "Solo Glitch Player",
        title: /^Solo Glitch Player$/,
        chapter: /^Глава \d/,
      },
    ]) {
      await page.getByLabel("Название манги").fill(query);
      await page.getByRole("button", { name: "Найти", exact: true }).click();
      const card = page
        .getByRole("region", { name: source, exact: true })
        .getByRole("button", { name: title })
        .first();
      await card.click({ timeout: 30_000 });
      const details = page.getByRole("dialog", { name: title });
      await details.getByRole("button", { name: chapter }).first().click({ timeout: 30_000 });
      const reader = page.getByRole("dialog", { name: "Читалка манги" });
      const image = reader.getByRole("img", { name: "Страница 1" });
      await image.waitFor({ timeout: 30_000 });
      await image.evaluate((element) => (element as HTMLImageElement).decode());
      await page.keyboard.press("Escape");
      await details.getByRole("button", { name: "Закрыть" }).click();
    }
  });
}

async function logicPart7({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("sources manages enabled catalogs in the wider navigation", async () => {
    const nav = page.getByRole("navigation", { name: "Манга" });
    await nav.getByRole("button", { name: "Источники" }).click();
    const bounds = await nav.boundingBox();

    if (bounds?.width !== 176) {
      throw new Error("manga navigation did not match the settings sidebar width");
    }

    const catalogs = page.getByRole("region", { name: "Каталоги", exact: true });
    await catalogs.getByRole("checkbox", { name: "MangaLib" }).waitFor();
    const dex = catalogs.getByRole("checkbox", { name: "MangaDex" });
    await dex.click();
    await catalogs.locator('[aria-label="MangaDex"][aria-checked="false"]').waitFor();
    await dex.click();
    await catalogs.locator('[aria-label="MangaDex"][aria-checked="true"]').waitFor();
    await catalogs.getByRole("checkbox", { name: "ReadManga" }).waitFor();
    await catalogs.getByRole("checkbox", { name: "AsuraScans" }).waitFor();
    await catalogs.getByRole("button", { name: "Настройки MangaLib" }).click();
    const sourceDialog = page.getByRole("dialog");
    const adult = sourceDialog.getByRole("checkbox", { name: "Показывать 18+" });
    await adult.waitFor();
    await adult.click();

    if (!(await adult.isChecked())) throw new Error("source adult visibility did not enable");
    await adult.click();

    if (await adult.isChecked()) throw new Error("source adult visibility did not disable");
    await page.keyboard.press("Escape");
    await sourceDialog.waitFor({ state: "hidden" });

    if (await page.getByLabel("Общий прокси", { exact: true }).count()) {
      throw new Error("proxy editing remained in the Manga tab");
    }
  });

  await step("MangaDex browses filtered catalog pages and opens a title", async () => {
    const nav = page.getByRole("navigation", { name: "Манга" });
    await nav.getByRole("button", { name: "Каталог", exact: true }).click();
    const source = page.getByRole("combobox", { name: "Источники" });
    await source.click();
    await page.getByRole("option", { name: "MangaDex", exact: true }).click();

    const catalog = page.getByRole("region", { name: "MangaDex", exact: true });
    await catalog.getByRole("listitem").first().waitFor({ timeout: 30_000 });
    const openFilters = page.getByRole("button", { name: "Фильтры", exact: true });
    await openFilters.click();
    const filters = page.getByRole("dialog");
    await filters.getByRole("checkbox", { name: "Продолжается", exact: true }).click();
    await filters.getByRole("button", { name: "Применить", exact: true }).click();
    await filters.waitFor({ state: "hidden" });
    await openFilters.getByText("1", { exact: true }).waitFor();

    const pager = page.getByRole("navigation", { name: "Навигация по страницам" });
    await pager.getByRole("button", { name: "Следующая страница" }).click();
    await pager.getByText("Страница 2", { exact: true }).waitFor();
    await catalog.getByRole("listitem").first().getByRole("button").click();
    const detail = page.getByRole("dialog");
    await detail.getByText("Главы", { exact: true }).waitFor({ timeout: 30_000 });
    await page.keyboard.press("Escape");
    await detail.waitFor({ state: "hidden" });
  });

  await step("manga proxy and chapter polling live in app settings", async () => {
    await clickTabByAnyOf(page, TAB.settings);
    const nav = page.getByRole("navigation", { name: "Разделы" });
    const integrations = nav.getByRole("button", { name: "Интеграции", exact: true });
    await integrations.waitFor();

    if (await integrations.isEnabled()) await integrations.click();
    const proxyTab = nav.getByRole("button", { name: "Прокси", exact: true });
    await proxyTab.waitFor();

    if (await proxyTab.isEnabled()) await proxyTab.click();
    const group = page.getByRole("region", { name: "Прокси манги" });
    const proxy = group.getByRole("textbox", { name: "Общий прокси", exact: true });
    await proxy.fill("http://127.0.0.1:18080");
    await nav.getByRole("button", { name: "Основное", exact: true }).click();
    await nav.getByRole("button", { name: "Уведомления", exact: true }).click();
    const polling = page
      .locator('[data-find-section="notifications.manga"]')
      .getByRole("checkbox", { name: /^Уведомлять об обновлениях манги/ });

    if (!(await polling.isChecked())) await polling.click();

    if (!(await polling.isChecked())) throw new Error("chapter polling did not enable");
    await polling.click();

    if (await polling.isChecked()) throw new Error("chapter polling did not disable");

    if (process.env.E2E_MEASURE_MANGA_REFRESH === "1") await polling.click();
    await nav.getByRole("button", { name: "Интеграции", exact: true }).click();

    if (await proxyTab.isEnabled()) await proxyTab.click();

    if ((await proxy.inputValue()) !== "http://127.0.0.1:18080") {
      throw new Error("the manga proxy value was not saved");
    }

    await proxy.fill("");
    await clickTabByAnyOf(page, TAB.manga);
  });
}

async function logicPart8({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("enable the manga tab", async () => {
    await waitForReady(page);
    await enableMangaTab(page, process.env.E2E_MEASURE_MANGA_REFRESH === "1");
  });

  await step("adult visibility moved out of general settings", async () => {
    await clickTabByAnyOf(page, TAB.settings);

    if (await page.getByRole("checkbox", { name: "Показывать 18+" }).count()) {
      throw new Error("adult visibility control remained in general settings");
    }
  });

  await step("manga shell renders", async () => {
    await clickTabByAnyOf(page, TAB.manga);
    await sleep(750);

    if (!page.url().includes("/manga")) {
      throw new Error(`expected /manga route, got ${page.url()}`);
    }

    for (const label of NAV_LABELS) {
      await expectVisible(page, label);
    }

    const errors = await page.locator('[role="alert"]').count();

    if (errors > 0) throw new Error("manga shell rendered an alert");
  });

  await step("library opens", async () => {
    await page.getByText("Библиотека", { exact: true }).first().click({ timeout: 10_000 });
    await sleep(500);
    const errors = await page.locator('[role="alert"]').count();

    if (errors > 0) throw new Error("manga library rendered an alert");
  });

  await step("history opens", async () => {
    await page.getByText("История", { exact: true }).first().click({ timeout: 10_000 });
    await page.getByRole("button", { name: "Очистить историю" }).waitFor();
  });

  await step("catalog browses MangaLib with paging and filters", async () => {
    const nav = page.getByRole("navigation", { name: "Манга" });
    await nav.getByRole("button", { name: "Каталог", exact: true }).click();
    const catalog = page.getByRole("region", { name: "MangaLib", exact: true });
    await catalog.getByRole("listitem").first().waitFor({ timeout: 30_000 });
    await page.getByRole("region", { name: "Сортировка", exact: true }).waitFor();

    if (await page.locator('[role="alert"]').count()) {
      throw new Error("the catalog rendered an alert");
    }

    const pager = page.getByRole("navigation", { name: "Навигация по страницам" });
    await pager.getByRole("button", { name: "Следующая страница" }).click();
    await pager.getByText("Страница 2", { exact: true }).waitFor();
    await pager.getByRole("button", { name: "Предыдущая страница" }).click();
    await pager.getByText("Страница 1", { exact: true }).waitFor();

    const before = await commandInvokes(page, "manga_catalog");
    const openFilters = page.getByRole("button", { name: "Фильтры", exact: true });
    await openFilters.click();
    const filters = page.getByRole("dialog");
    const boxes = filters.getByRole("checkbox");
    await boxes.first().click();
    await boxes.nth(1).click();
    const checked = await filters.evaluate(
      (dialog) => dialog.querySelectorAll('[role="checkbox"][aria-checked="true"]').length,
    );

    if (checked < 2) {
      throw new Error(`the filter dialog recorded ${checked} of 2 checked options`);
    }
    await filters.getByRole("button", { name: "Применить", exact: true }).click();
    await filters.waitFor({ state: "hidden" });
    const badge = openFilters.getByText(/^\d+$/);
    await badge.waitFor();

    if (Number(await badge.textContent()) < 1) {
      throw new Error("the filters button did not show the applied filter count");
    }

    await page.waitForFunction(
      ({ command, count }) => {
        const read = (
          window as unknown as {
            __iluhaTransportStats?: () => { command: string; invokes: number }[];
          }
        ).__iluhaTransportStats;

        return (read?.().find((stat) => stat.command === command)?.invokes ?? 0) > count;
      },
      { command: "manga_catalog", count: before },
    );

    await openFilters.click();
    await filters.getByRole("button", { name: "Сбросить", exact: true }).click();
    await filters.waitFor({ state: "hidden" });
    await badge.waitFor({ state: "hidden" });
  });

  await logicPart7({ step, page });
}

async function logicPart9({
  step,
  page,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
}) {
  await step("enable manga and choose the modern reader settings in Appearance", async () => {
    await waitForReady(page);
    await enableMangaTab(page, false, "standard");
    await clickTabByAnyOf(page, TAB.settings);
    const mainSettings = page.getByRole("button", { name: "Основное", exact: true });
    const appearance = page.getByRole("button", { name: "Оформление", exact: true });
    await mainSettings.waitFor();

    if (await mainSettings.isEnabled()) await mainSettings.click();

    await appearance.waitFor();

    if (await appearance.isEnabled()) await appearance.click();
    const style = page
      .locator('[data-find-section="theme.experimental"]')
      .getByRole("combobox", { name: "Настройки читалки", exact: true });
    await style.getByText("Стандартный", { exact: true }).waitFor();
    await style.click();
    await page.getByRole("option", { name: "Современный", exact: true }).click();
    await style.getByText("Современный", { exact: true }).waitFor();
    await clickTabByAnyOf(page, TAB.manga);
  });
}

async function logicPart10({
  page,
  outDir,
}: {
  page: import("../../../node_modules/playwright-core/types/types").Page;
  outDir: string;
}) {
  const nav = page.getByRole("navigation", { name: "Манга" });
  await nav.getByRole("button", { name: "Источники" }).click();
  const novels = page.getByRole("heading", { name: "Новеллы" }).locator("..");
  const source = novels.getByRole("checkbox", { name: "RanobeLib" });

  if (!(await source.isChecked())) await source.click();
  await novels.locator('[aria-label="RanobeLib"][aria-checked="true"]').waitFor();

  await nav.getByRole("button", { name: "Поиск", exact: true }).click();
  await page.getByLabel("Название манги").fill("Mother of Learning");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await page
    .getByRole("region", { name: "RanobeLib", exact: true })
    .getByRole("button", { name: /Мать Ученья/ })
    .first()
    .click({ timeout: 30_000 });
  const details = page.getByRole("dialog", { name: "Мать Ученья" });
  await details
    .getByRole("button", { name: /^Том 1, глава 1(?:\s|$)/ })
    .first()
    .click({ timeout: 30_000 });
  const reader = page.locator('dialog[aria-label="Читалка новеллы"] [data-reader-scroll]');
  await reader.locator("[data-novel-block] p").first().waitFor({ timeout: 30_000 });

  const dialog = page.getByRole("dialog", { name: "Читалка новеллы" });
  await page.mouse.move(350, 50);
  await dialog.getByRole("button", { name: "Выбрать главу" }).waitFor();
  await dialog.getByRole("button", { name: "Настройки", exact: true }).click();
  const preferences = dialog.getByRole("dialog", { name: "Настройки", exact: true });
  await preferences.getByRole("group", { name: "Шрифт", exact: true }).waitFor();

  const condition4 =
    (await preferences.evaluate((element) => getComputedStyle(element).borderRadius)) !== "0px";

  if (condition4) {
    throw new Error("the centered reader settings had rounded corners");
  }

  await preferences.getByRole("button", { name: "Verdana" }).click();
  await preferences.getByRole("region", { name: "Образец текста" }).waitFor();
  await preferences.getByRole("button", { name: "Страница", exact: true }).click();
  await preferences.getByRole("button", { name: "Тёмная", exact: true }).click();
  const surround = preferences.getByRole("combobox", { name: "Фон вокруг страницы" });
  await surround.click();
  await page.keyboard.press("Escape");
  await page.getByRole("option", { name: "Светлый", exact: true }).waitFor({ state: "hidden" });
  await surround.waitFor();
  await surround.click();
  await page.getByRole("option", { name: "Светлый", exact: true }).click();

  const family = await reader
    .locator("article")
    .first()
    .evaluate((article) => getComputedStyle(article).fontFamily);

  if (!family.includes("Verdana")) {
    throw new Error("Novel typeface did not change");
  }

  const colors = await reader.evaluate((element) => {
    const article = element.querySelector("article");
    const surface = element.closest("dialog");

    if (!article || !surface) throw new Error("Missing novel page");

    return [
      getComputedStyle(article).color,
      getComputedStyle(article).backgroundColor,
      getComputedStyle(surface).backgroundColor,
    ];
  });

  if (colors.join("|") !== "rgb(255, 255, 255)|rgb(0, 0, 0)|rgb(236, 233, 225)") {
    throw new Error("Page preset and surrounding background were not independent");
  }

  await page.screenshot({ path: join(outDir, "novel-reader-settings.png") });
  await dialog
    .getByRole("dialog", { name: "Настройки", exact: true })
    .getByRole("button", { name: "Закрыть" })
    .click();
  await page.screenshot({ path: join(outDir, "novel-reader.png") });
  await page.mouse.move(350, 570);
  await dialog.getByRole("button", { name: "Перейти к позиции в главе" }).click();
  await dialog.getByRole("button", { name: "50%", exact: true }).click();
  await page.waitForFunction(
    () => (document.querySelector<HTMLElement>("[data-reader-scroll]")?.scrollTop ?? 0) > 100,
  );
  await page.keyboard.press("Shift+ArrowLeft");
  await page.waitForFunction(
    () => document.querySelector<HTMLElement>("[data-reader-scroll]")?.scrollTop === 0,
  );

  await reader.focus();
  await page.keyboard.press("Space");
  await dialog.locator("[data-reader-auto-indicator]").waitFor();
  await page.waitForFunction(() => {
    const viewport = document.querySelector<HTMLElement>('[aria-label="Текст главы"]');

    return (viewport?.scrollTop ?? 0) > 0;
  });
  await page.keyboard.press("Space");

  const activeBlock = (element: HTMLElement) => {
    const top = element.getBoundingClientRect().top + 8;

    return [...element.querySelectorAll("[data-novel-block]")].findIndex(
      (block) => block.getBoundingClientRect().bottom > top,
    );
  };

  const restoreReads = await commandInvokes(page, "manga_novel_position");

  return { details, reader, dialog, activeBlock, restoreReads };
}

async function logicPart11({
  step,
  page,
  skip,
  outDir,
}: {
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>;
  page: import("../../../node_modules/playwright-core/types/types").Page;
  skip: (name: string, reason: string) => Promise<void>;
  outDir: string;
}) {
  await step("wide pages turn by half", async () => {
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    await reader.getByRole("button", { name: "Настройки" }).click();
    const panel = reader.getByRole("dialog", { name: "Настройки", exact: true });
    await panel.getByRole("button", { name: "Страница", exact: true }).click();
    await panel.getByRole("checkbox", { name: "Разделять широкие страницы" }).click();
    await page.keyboard.press("Escape");
    const image = reader.getByRole("img", { name: "Страница 2" });
    await image.evaluate(async (element) => {
      const canvas = document.createElement("canvas");
      canvas.width = 800;
      canvas.height = 400;
      const context = canvas.getContext("2d");

      if (!context) throw new Error("Could not generate a wide image");
      context.fillStyle = "white";
      context.fillRect(0, 0, 800, 400);
      context.fillStyle = "gold";
      context.fillRect(40, 20, 360, 360);
      context.fillStyle = "navy";
      context.fillRect(400, 20, 360, 360);
      const img = element as HTMLImageElement;
      img.src = canvas.toDataURL();
      await img.decode();
    });
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLImageElement>('dialog[open] img[alt="Страница 2"]')?.style
          .transform === "translateX(-50%)",
    );
    await reader.focus();
    await page.keyboard.press("ArrowLeft");

    if (await image.evaluate((element) => (element as HTMLImageElement).style.transform)) {
      throw new Error("turning the wide page did not show its other half");
    }
  });

  await step("strip mode keeps the visible page when settings close", async () => {
    const reader = page.getByRole("dialog", { name: "Читалка манги" });
    const settings = reader.getByRole("button", { name: "Настройки" });
    await settings.click();
    const panel = reader.getByRole("dialog", { name: "Настройки", exact: true });
    await panel.getByRole("button", { name: "Чтение", exact: true }).click();
    await panel.getByRole("button", { name: "Лента", exact: true }).click();
    const strip = reader.locator("[data-manga-strip]");
    const visiblePage = strip.locator('[data-index="1"] img');
    await visiblePage.evaluate(async (image) => {
      if (!(image instanceof HTMLImageElement)) throw new TypeError("Expected a manga page");
      await image.decode();
    });
    const anchor = await visiblePage.elementHandle();
    const position = await strip.evaluate((element) => element.scrollTop);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });

    if (!(await visiblePage.evaluate((image, previous) => image === previous, anchor))) {
      throw new Error("Closing settings remounted the visible strip page");
    }

    if (Math.abs((await strip.evaluate((element) => element.scrollTop)) - position) > 2) {
      throw new Error("Closing settings shifted the strip viewport");
    }

    await settings.click();
    await panel.getByRole("button", { name: "Чтение", exact: true }).click();
    await panel.getByRole("button", { name: "Разворот", exact: true }).click();
    await page.keyboard.press("Escape");
  });

  await logicPart3({ skip, step, page, outDir });

  await logicPart6({ step, page });

  await step("AniList manga mode searches the public catalog", async () => {
    await clickTabByAnyOf(page, TAB.anilist);
    const modes = page.getByRole("group", { name: "Режим профиля Аниме / Манга" });
    await modes.getByRole("button", { name: "Манга", exact: true }).click();
    await modes.getByRole("button", { name: "Манга", exact: true, pressed: true }).waitFor();
    await page.getByRole("textbox", { name: "Название манги" }).fill("Yotsuba");
    await page.getByRole("button", { name: "Найти", exact: true }).click();
    await page
      .getByRole("button", { name: /Yotsuba/i })
      .first()
      .waitFor({ timeout: 30_000 });
  });
}
