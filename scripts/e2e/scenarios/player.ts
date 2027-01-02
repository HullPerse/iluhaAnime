import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import type { Page } from "playwright-core";
import * as z from "zod/mini";
import { SCHEMA_VERSIONS } from "../../../src/config/persistence/schema.versions.config";

import { clickTabByAnyOf, invoke, invokeRetryOnBusy, sleep, TAB, waitForReady } from "../cdp";
import type { Scenario, ScenarioContext } from "../harness";

const sessions = z.object({
  sessions: z.array(
    z.object({
      title: z.string(),
      subtitle: z.string(),
      status: z.string(),
      timeline: z.object({ end: z.number(), position: z.number() }),
      controls: z.object({ next: z.boolean() }),
    }),
  ),
});
const appearance = {
  pauseOnVideoClick: true,
  parseTitlesPlayer: true,
  eofMode: "none",
  startup: { volume: 0 },
};

function ffmpeg(dir: string, args: string[]): void {
  const result = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    cwd: dir,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) throw new Error(result.stderr || String(result.error));
}

function smtc(...args: string[]): string {
  const result = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/e2e/smtc-session.ps1", ...args],
    { encoding: "utf8", windowsHide: true, timeout: 15_000 },
  );
  if (result.status !== 0) throw new Error(result.stderr || String(result.error));

  return result.stdout;
}

async function until<T>(probe: () => T | undefined | Promise<T | undefined>, label: string) {
  const deadline = Date.now() + 30_000;
  do {
    const value = await probe();
    if (value !== undefined) return value;
    await sleep(250);
  } while (Date.now() < deadline);

  throw new Error(`Timed out waiting for ${label}`);
}

function ready(title: string, subtitle?: string) {
  const values = sessions.parse(JSON.parse(smtc("-Action", "inspect")));

  return values.sessions.find(
    (session) =>
      session.title === title &&
      (subtitle === undefined || session.subtitle === subtitle) &&
      ["Playing", "Paused"].includes(session.status) &&
      session.timeline.end >= 24,
  );
}

function close(pid: number) {
  smtc("-Action", "close", "-ProcessId", String(pid));
}

async function open(
  page: Page,
  pid: number,
  title: string,
  command: string,
  args: Record<string, unknown>,
  subtitle?: string,
  beforeClose?: () => Promise<void>,
) {
  let failure: unknown;
  const done = invoke(page, command, { ...args, appearance }).catch((error: unknown) => {
    failure = error;
  });
  const session = await until(() => {
    if (failure) throw failure;

    return ready(title, subtitle);
  }, title);
  await beforeClose?.();
  close(pid);
  await Promise.race([
    done,
    sleep(10_000).then(() => {
      throw new Error("Native close timed out");
    }),
  ]);
  if (failure) throw failure;

  return session;
}

function serveFixtures(dir: string, requests: MediaRequest[]) {
  return createServer((request, response) => {
    const file = (request.url ?? "").split("?")[0].slice(1);
    const range = request.headers.range ?? "";
    const tag = request.headers["x-player-smoke"];
    requests.push({ file, range, tag: typeof tag === "string" ? tag : "" });
    if (file === "unavailable.mp4") {
      response.writeHead(503).end();
      return;
    }
    if (file === "fixture.vtt") {
      response
        .writeHead(200, { "Content-Type": "text/vtt" })
        .end("WEBVTT\n\n00:00:07.000 --> 00:00:10.000\nFixture subtitle\n");
      return;
    }
    const allowedFile =
      /^(?:source\.mp4|fixture\.(?:mpd|m3u8)|(?:init|chunk)-[\w-]+\.m4s|fixture\d+\.ts)$/.test(
        file,
      );
    if (!allowedFile) {
      response.writeHead(404).end();
      return;
    }
    const path = join(dir, file);
    const bytes = statSync(path, { throwIfNoEntry: false });
    if (!bytes?.isFile()) {
      response.writeHead(404).end();
      return;
    }
    const data = readFileSync(path);
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    const start = match ? Number(match[1]) : 0;
    const end = match?.[2] ? Math.min(Number(match[2]) + 1, bytes.size) : bytes.size;
    if (start >= end) {
      response.writeHead(416, { "Content-Range": `bytes */${bytes.size}` }).end();
      return;
    }
    const contentType = file.endsWith(".mpd")
      ? "application/dash+xml"
      : file.endsWith(".m3u8")
        ? "application/vnd.apple.mpegurl"
        : file.endsWith(".ts")
          ? "video/mp2t"
          : "video/mp4";
    response
      .writeHead(match ? 206 : 200, {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start,
        ...(match && { "Content-Range": `bytes ${start}-${end - 1}/${bytes.size}` }),
      })
      .end(data.subarray(start, end));
  });
}

async function verifyProfile({
  page,
  outDir,
  nativePid,
  step,
  title,
  queueDir,
  second,
}: Pick<ScenarioContext, "page" | "outDir" | "step"> & {
  nativePid: number;
  title: string;
  queueDir: string;
  second: string;
}) {
  await step("folder route opens the selected file and resumes a legacy profile", async () => {
    await page.evaluate(
      ({ folder, file, version }) => {
        localStorage.removeItem("iluha.v1.player");
        localStorage.removeItem("iluha.v1.player.lastgood");
        localStorage.removeItem("iluha.v1.media");
        localStorage.removeItem("iluha.v1.media.lastgood");
        localStorage.setItem(
          "iluha.v1.settings",
          JSON.stringify({
            f: 1,
            store: "settings",
            sv: version,
            data: { savedFolderPaths: [folder] },
          }),
        );
        localStorage.setItem(
          "playerState",
          JSON.stringify({
            state: {
              volume: 0,
              settings: { brightness: 112, loupeMode: "shader" },
            },
          }),
        );
        localStorage.setItem(
          "mediaState",
          JSON.stringify({
            state: {
              entries: [
                {
                  path: file,
                  position: 8,
                  duration: 25,
                  audioTrack: 2,
                  subtitleTrack: "no",
                  subOffset: -0.5,
                  audioOffset: 0.25,
                  lastPlayed: 1,
                },
              ],
            },
          }),
        );
      },
      { folder: queueDir, file: second, version: SCHEMA_VERSIONS.settings },
    );
    await page.reload();
    await waitForReady(page);
    await clickTabByAnyOf(page, TAB.player);
    await page.getByText("queue", { exact: true }).click();
    const row = page.getByRole("button").and(page.locator(`[title="${title} S01E02.mp4"]`));
    await row.click({ button: "right", modifiers: ["Control"] });
    const resumed = await until(() => ready(title, "Сезон 1, Серия 2"), "folder playback");
    if (resumed.timeline.position < 7.5) throw new Error("Legacy position was not restored");
    close(nativePid);
    const watch = await until(async () => {
      const value = await invoke<{ audioDelay?: number; subDelay?: number } | null>(
        page,
        "player_load_watch",
        { path: second },
      );
      return value?.audioDelay === 0.25 && value.subDelay === -0.5 ? value : undefined;
    }, "legacy delays written to SQLite");
    const key = `native-tracks:v1:${second}`;
    const cached = await invoke<{ payload: string } | null>(page, "get_app_cache", {
      namespace: "player",
      key,
    });
    const tracks = z
      .object({ audio: z.object({ id: z.literal(2) }), subtitles: z.literal("off") })
      .parse(JSON.parse(cached?.payload ?? "null"));
    writeFileSync(
      join(outDir, "native-profile.json"),
      JSON.stringify({ resumed, watch, tracks }, null, 2),
    );
  });
}

interface MediaRequest {
  file: string;
  tag: string;
  range: string;
}

async function verifyCatalog({
  page,
  nativePid,
  step,
  title,
  base,
  requests,
}: Pick<ScenarioContext, "page" | "step"> & {
  nativePid: number;
  title: string;
  base: string;
  requests: MediaRequest[];
}) {
  const direct = `${base}/source.mp4`;
  for (const [type, name] of [
    ["mp4", "source.mp4"],
    ["dash", "fixture.mpd"],
    ["hls", "fixture.m3u8"],
  ]) {
    await step(`catalog ${type} resumes and saves progress with source headers`, async () => {
      const mediaUrl = `${base}/${name}`;
      const watchKey = `stream:smoke:${Date.now()}:${type}`;
      const headers = { "X-Player-Smoke": type };
      const mediaTitle = `${title} ${type}`;
      const session = await open(
        page,
        nativePid,
        mediaTitle,
        "player_open_native_catalog",
        {
          stream: {
            sourceId: "fixture",
            sourceName: "Fixture",
            mediaId: "fixture",
            mediaTitle,
            episodeId: "1",
            episodeNumber: 1,
            episodeTitle: "",
            watchKey,
            headers,
            quality: "320p",
            variantId: "Fixture:1",
            mediaUrl,
            resume: 8,
            paused: true,
            sources: [
              {
                url: mediaUrl,
                type,
                quality: "320",
                label: "320p",
                headers,
                providerSections: { opening: [0, 3], ending: [22, 24] },
              },
            ],
            subtitles: [
              {
                id: type,
                url: `${base}/fixture.vtt`,
                language: "Russian",
                isDefault: true,
                headers,
              },
            ],
          },
        },
        undefined,
        async () => {
          await until(
            () =>
              requests.find((request) => request.file === "fixture.vtt" && request.tag === type),
            "provider subtitle request",
          );
        },
      );
      if (Math.abs(session.timeline.position - 8) > 0.5) {
        throw new Error("Catalog resume point changed");
      }
      if (!requests.some((request) => request.file === name && request.tag === type)) {
        throw new Error("Loopback origin did not receive the source header");
      }
      await until(async () => {
        const watch = await invoke<{ position: number } | null>(page, "player_load_watch", {
          path: watchKey,
        });
        return watch && Math.abs(watch.position - 8) < 0.5 ? watch : undefined;
      }, "catalog progress checkpoint");
    });
  }
  await step("catalog MP4 falls back to another advertised quality on HTTP failure", async () => {
    const failed = `${base}/unavailable.mp4`;
    const mediaTitle = `${title} recovery`;
    await open(page, nativePid, mediaTitle, "player_open_native_catalog", {
      stream: {
        sourceId: "fixture",
        sourceName: "Fixture",
        mediaId: "fixture",
        mediaTitle,
        episodeId: "2",
        episodeNumber: 2,
        episodeTitle: "",
        watchKey: `stream:smoke:${Date.now()}:recovery`,
        headers: { "X-Player-Smoke": "recovery" },
        quality: "720p",
        variantId: "Fixture:1",
        mediaUrl: failed,
        sources: [
          { url: failed, type: "mp4", quality: "720", label: "720p" },
          { url: direct, type: "mp4", quality: "320", label: "320p" },
        ],
      },
    });
    const attempts = requests.filter((request) => request.tag === "recovery");
    if (
      attempts[0]?.file !== "unavailable.mp4" ||
      !attempts.some((request) => request.file === "source.mp4")
    ) {
      throw new Error("Catalog did not recover through the advertised lower quality");
    }
  });
}

export const player: Scenario = {
  name: "player",
  async run({ page, outDir, nativePid, step, skip }) {
    if (nativePid === undefined) {
      await skip("native player", "Run with --optimized to target the isolated app PID");
      return;
    }
    const title = `Cutover ${Date.now()}`;
    const dir = join(outDir, "player-fixtures");
    const queueDir = join(dir, "queue");
    mkdirSync(queueDir, { recursive: true });
    const media = join(dir, "source.mp4");
    const first = join(queueDir, `${title} S01E01.mp4`);
    const second = join(queueDir, `${title} S01E02.mp4`);
    ffmpeg(dir, [
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=320x240:r=24:d=25",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=44100:cl=mono",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=48000:cl=mono",
      "-map",
      "0:v",
      "-map",
      "1:a",
      "-map",
      "2:a",
      "-metadata:s:a:0",
      "language=eng",
      "-metadata:s:a:1",
      "language=jpn",
      "-t",
      "25",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-g",
      "48",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      media,
    ]);
    copyFileSync(media, first);
    copyFileSync(media, second);
    ffmpeg(dir, ["-i", media, "-c", "copy", "-f", "dash", "-seg_duration", "2", "fixture.mpd"]);
    ffmpeg(dir, [
      "-i",
      media,
      "-c",
      "copy",
      "-f",
      "hls",
      "-hls_time",
      "2",
      "-hls_playlist_type",
      "vod",
      "fixture.m3u8",
    ]);

    const requests: MediaRequest[] = [];
    const origin = serveFixtures(dir, requests);
    await new Promise<void>((resolve, reject) => {
      origin.once("error", reject);
      origin.listen(0, "127.0.0.1", resolve);
    });
    try {
      const address = origin.address();
      if (!address || typeof address === "string") throw new Error("No loopback origin");
      const base = `http://127.0.0.1:${address.port}`;
      const direct = `${base}/source.mp4`;
      await step("local file renders in GPUI", async () => {
        await open(
          page,
          nativePid,
          title,
          "player_open_native_local",
          { path: first },
          "Сезон 1, Серия 1",
        );
      });

      await verifyProfile({ page, outDir, nativePid, step, title, queueDir, second });

      await step("M3U opens as an ordered native queue", async () => {
        const path = join(dir, "queue.m3u");
        writeFileSync(path, `#EXTM3U\nqueue/${title} S01E01.mp4\n${direct}\n`);
        const session = await open(
          page,
          nativePid,
          title,
          "player_open_native_local",
          { path },
          "Сезон 1, Серия 1",
          async () => {
            smtc("-Action", "next", "-Title", title);
            await until(() => ready("source"), "HTTP item in the mixed playlist");
          },
        );
        if (!session.controls.next) throw new Error("M3U did not expose its second item");
      });

      await step("completed torrent opens with its native queue", async () => {
        const torrent = await invokeRetryOnBusy<{ id: number; info_hash: string }>(
          page,
          "create_torrent_from_folder",
          { sourceDir: queueDir },
        );
        await until(async () => {
          const rows = await invoke<{ id: number; finished: boolean }[]>(page, "list_torrents");
          return rows.find((row) => row.id === torrent.id && row.finished);
        }, "torrent payload check");
        const session = await open(
          page,
          nativePid,
          title,
          "player_open_native_local",
          {
            path: first,
            torrent: { id: torrent.id, infoHash: torrent.info_hash },
          },
          "Сезон 1, Серия 1",
        );
        if (!session.controls.next) throw new Error("Torrent did not expose its next episode");
      });

      await step("Open URL action opens MP4 through native HTTP", async () => {
        await page.getByRole("button", { name: "Открыть ссылку", exact: true }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("textbox").fill(direct);
        await dialog.getByRole("button", { name: "Открыть ссылку", exact: true }).click();
        await until(() => ready("127.0.0.1"), "direct HTTP playback");
        close(nativePid);
      });

      await verifyCatalog({ page, nativePid, step, title, base, requests });
    } finally {
      origin.closeAllConnections();
      await new Promise<void>((resolve) => origin.close(() => resolve()));
      writeFileSync(join(outDir, "native-requests.json"), JSON.stringify(requests, null, 2));
    }
  },
};
