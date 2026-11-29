import { join } from "node:path";
import { SCHEMA_VERSIONS } from "../../../src/config/persistence/schemaVersions.config";
import {
  clickTabByAnyOf,
  invoke,
  sleep,
  TAB,
  waitForReady,
} from "../cdp";
import type { Scenario } from "../harness";

export const streaming: Scenario = {
  name: "streaming",
  async run({ page, step, outDir }) {
    await step("enable streaming in isolated settings", async () => {
      await page.evaluate((sv) => {
        const key = "iluha.v1.settings";
        const raw = localStorage.getItem(key);
        const envelope = raw
          ? (JSON.parse(raw) as { data: Record<string, unknown> })
          : { f: 1, store: "settings", sv, data: {} };
        envelope.data = {
          ...envelope.data,
          streamTabEnabled: true,
          playerPrewarmEnabled: true,
        };
        localStorage.setItem(key, JSON.stringify(envelope));
      }, SCHEMA_VERSIONS.settings);
      await page.reload();
      await waitForReady(page);
      await invoke(page, "plugin:window|set_focus", { label: "main" });
      await clickTabByAnyOf(page, ["Стриминг", "Streaming", "Stream"]);
    });
    await step("hidden player prewarm does not take focus", async () => {
      await invoke(page, "player_prewarm");
      await sleep(500);

      if (
        !(await invoke<boolean>(page, "plugin:window|is_focused", {
          label: "main",
        }))
      ) {
        throw new Error("hidden prewarm took focus from the main window");
      }
    });
    await step("sort controls fit their visible row", async () => {
      const bar = page.getByRole("region", { name: "Сортировка", exact: true });
      await bar.waitFor();
      await page.screenshot({ path: join(outDir, "streaming-wide.png") });
      const clipped = await bar
        .locator("button[aria-current]")
        .evaluateAll((buttons) =>
          buttons.some((button) => {
            const b = button.getBoundingClientRect();
            const p = button.parentElement?.getBoundingClientRect();

            return (
              p !== undefined && (b.right > p.right + 1 || b.left < p.left - 1)
            );
          }),
        );

      if (clipped) throw new Error("active sort button is clipped");
    });
    await step("narrow sort row keeps buttons inside its clip", async () => {
      const bar = page
        .locator("section[aria-label]")
        .filter({ has: page.locator("button[aria-current]") });
      await bar.evaluate((element) => {
        element.style.width = "220px";
      });

      try {
        await sleep(200);
        const clipped = await bar
          .locator("button[aria-current]")
          .evaluateAll((buttons) =>
            buttons.some((button) => {
              const outer = button.parentElement?.getBoundingClientRect();
              const inner = button.getBoundingClientRect();

              return outer !== undefined && inner.right > outer.right + 1;
            }),
          );

        if (clipped) throw new Error("narrow row clips the active sort button");
        await page.screenshot({
          path: join(outDir, "streaming-narrow-sort.png"),
        });
      } finally {
        await bar.evaluate((element) => {
          element.style.width = "";
        });
        await sleep(200);
      }
    });
    await step("switch to KickAssAnime catalog and search", async () => {
      await page.getByRole("combobox").first().click();
      await page.getByRole("option", { name: "KickAssAnime", exact: true }).click();
      await page.locator("[data-main-search]").fill("Frieren");
      await page.locator("[data-main-search]").press("Enter");
      await page
        .locator("[data-stream-card]")
        .first()
        .waitFor({ timeout: 45000 });

      if (
        await page
          .getByRole("region", { name: "Сортировка", exact: true })
          .count()
      )
        throw new Error("KickAssAnime exposes unsupported sort row");
      await page.screenshot({ path: join(outDir, "streaming-kickassanime.png") });
    });
    await step("KickAssAnime resolves a 1080p source", async () => {
      const search = await invoke<{ items: { id: string }[] }>(
        page,
        "kickassanime_search",
        { input: { query: "Frieren", page: 1 } },
      );
      const anime = search.items[0];

      if (!anime) throw new Error("KickAssAnime search is empty");
      const title = await invoke<{
        episodes: { id: string }[];
      }>(page, "kickassanime_title", { input: { slug: anime.id } });
      const episode = title.episodes[0];

      if (!episode) throw new Error("KickAssAnime title has no episodes");
      const players = await invoke<{ id: string; player: string }[]>(
        page,
        "kickassanime_players",
        { input: { episodeId: episode.id } },
      );
      const firstPlayer = players[0];

      if (!firstPlayer) throw new Error("KickAssAnime has no players");
      const sources = await invoke<
        { quality: string; url: string; subtitles: unknown[] }[]
      >(page, "kickassanime_stream_sources", {
        input: {
          episodeId: episode.id,
          variantId: `${firstPlayer.player}:${firstPlayer.id}`,
        },
      });
      const best = sources[0];

      if (!best) throw new Error("KickAssAnime returned no source");

      if (best.quality !== "1080p")
        throw new Error(`KickAssAnime topped out at ${best.quality}`);

      if (!/^https?:/.test(best.url))
        throw new Error(`KickAssAnime source is not a URL: ${best.url}`);
    });
    await step(
      "integrations contain one AnimeLib proxy and no account section",
      async () => {
        await clickTabByAnyOf(page, TAB.settings);
        await page
          .getByRole("button", { name: "Интеграции", exact: true })
          .click();
        await page.locator('[data-find-section="proxy.stream"]').waitFor();

        if (await page.locator('[data-find-section="proxy.animelib"]').count())
          throw new Error("duplicate account section remains");
      },
    );

  },
};
