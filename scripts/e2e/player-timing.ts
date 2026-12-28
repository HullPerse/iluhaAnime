import type { Browser, Page } from "playwright-core";
import * as z from "zod/mini";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { attempt } from "@hullperse/hp_utils/attempt";

import { connectCdp, invoke, isAppUrl, sleep, waitForReady } from "./cdp";
import { outRoot, stopProcessTree } from "./harness";
import type { PlayerDiagnostics } from "../../src/types/player/diagnostics";

const RUNS = Number(process.env.BENCH_RUNS ?? "3");
const TIMEOUT_MS = Number(process.env.BENCH_TIMEOUT ?? "45000");

if (!Number.isInteger(RUNS) || RUNS < 1) throw new Error("BENCH_RUNS must be a positive integer");

if (!Number.isFinite(TIMEOUT_MS) || TIMEOUT_MS <= 0) {
  throw new Error("BENCH_TIMEOUT must be positive");
}
const SKIP_STREAM = process.env.BENCH_SKIP_STREAM === "1";
const SKIP_LOCAL = process.env.BENCH_SKIP_LOCAL === "1";
const WARM = process.env.BENCH_WARM === "1";
const STREAM_QUERY = process.env.BENCH_STREAM_QUERY ?? "Frieren";
const SKIP_TRACKS = process.env.BENCH_SKIP_TRACKS === "1";

async function mainWindow(browser: Browser): Promise<Page> {
  const started = now();

  while (now() - started < 120_000) {
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        const url = page.url();

        if (isAppUrl(url) && !url.includes("/player-window")) return page;
      }
    }

    await sleep(200);
  }

  throw new Error("the main window did not appear");
}

function qualityRank(label: string): number {
  const digits = label.replace(/\D/g, "");

  return digits.length > 0 ? Number(digits) : 0;
}

function samePath(observed: string | null, expected: string): boolean {
  if (!observed) return false;
  const normalize = (value: string) =>
    value
      .replace(/^\\\\\?\\/, "")
      .replaceAll("\\", "/")
      .toLowerCase();

  return normalize(observed) === normalize(expected);
}

function bestSource(sources: StreamSource[]): StreamSource | undefined {
  return [...sources].sort((left, right) => qualityRank(right.label) - qualityRank(left.label))[0];
}

interface TimingCorpus {
  playlist: string[];
  hevc: string;
  multiTrack: string;
}

function readCorpus(): TimingCorpus | null {
  if (SKIP_LOCAL && !WARM) return null;
  const file = process.env.BENCH_CORPUS;

  if (!file) {
    throw new Error(
      "Set BENCH_CORPUS to a JSON file with playlist (at least two paths), hevc and multiTrack paths",
    );
  }

  const value: unknown = JSON.parse(readFileSync(file, "utf-8"));

  if (typeof value !== "object" || value === null) throw new Error("Invalid BENCH_CORPUS object");
  const row = value as Record<string, unknown>;

  if (!Array.isArray(row.playlist) || row.playlist.length < 2) {
    throw new Error(
      "BENCH_CORPUS requires playlist (at least two paths), hevc and multiTrack paths",
    );
  }

  const playlistValid = row.playlist.every(
    (path: unknown) => typeof path === "string" && path.length > 0,
  );

  if (!playlistValid) {
    throw new Error(
      "BENCH_CORPUS requires playlist (at least two paths), hevc and multiTrack paths",
    );
  }

  if (typeof row.hevc !== "string" || typeof row.multiTrack !== "string") {
    throw new Error(
      "BENCH_CORPUS requires playlist (at least two paths), hevc and multiTrack paths",
    );
  }

  const base = dirname(resolve(file));
  const corpus = {
    playlist: (row.playlist as string[]).map((path) => resolve(base, path)),
    hevc: resolve(base, row.hevc),
    multiTrack: resolve(base, row.multiTrack),
  };

  for (const path of [...corpus.playlist, corpus.hevc, corpus.multiTrack]) {
    if (!existsSync(path) || !statSync(path).isFile()) {
      throw new Error(`Corpus file does not exist: ${path}`);
    }
  }

  return corpus;
}

const corpus = readCorpus();
const LOCAL_PLAYLIST = corpus?.playlist ?? [];
const BDRIP = corpus?.hevc ?? "";
const REMUX = corpus?.multiTrack ?? "";

const DROPDOWN = 'button[aria-haspopup="listbox"]';

function now(): number {
  return performance.now();
}

function fmt(ms: number): string {
  return ms < 0 ? "-" : ms.toFixed(1);
}

function percentile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);

  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}

interface Sample {
  scenario: string;
  metric: string;
  ms: number;
}

const samples: Sample[] = [];
const failures: string[] = [];
const nativeStartupTraces: { scenario: string; diagnostics: PlayerDiagnostics }[] = [];
const startupTraces: {
  scenario: string;
  timeOrigin: number;
  resources: { name: string; startTime: number; responseEnd: number; duration: number }[];
  paints: { name: string; startTime: number }[];
  marks: { name: string; startTime: number }[];
  measures: { name: string; startTime: number; duration: number; detail: unknown }[];
}[] = [];
const reportPath = resolve(
  process.env.BENCH_REPORT ?? join(outRoot(), `player-timing-${Date.now()}.json`),
);

function writeTimingReport(): void {
  const groups = new Map<string, number[]>();

  for (const sample of samples) {
    const scenario = sample.scenario
      .replace(/\(\d+(?:\/\d+)?\)/g, "(run)")
      .replace(/, \d+\/\d+\)/g, ")");
    const key = JSON.stringify([scenario, sample.metric]);
    const values = groups.get(key) ?? [];
    values.push(sample.ms);
    groups.set(key, values);
  }

  const summary = [...groups].map(([key, values]) => ({
    group: JSON.parse(key) as [string, string],
    count: values.length,
    min: Math.min(...values),
    p50: percentile(values, 0.5),
    p95: percentile(values, 0.95),
    max: Math.max(...values),
  }));
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(
    reportPath,
    JSON.stringify(
      {
        recordedAt: new Date().toISOString(),
        profile: process.env.BENCH_PROFILE ?? "unspecified",
        runs: RUNS,
        warm: WARM,
        corpus,
        limitations: [
          "Polling samples are upper bounds and include CDP/IPC observation overhead.",
          "Video dimensions and vo-configured do not prove first-frame presentation.",
          "Volume availability does not prove frontend configuration is complete.",
          "Cold player means recreated player resources, not a cold OS file cache.",
        ],
        samples,
        startupTraces,
        nativeStartupTraces,
        summary,
        failures,
      },
      null,
      2,
    ),
  );
}

function record(scenario: string, metric: string, ms: number): void {
  if (ms < 0) {
    failures.push(`${scenario}: ${metric} timed out`);

    return;
  }

  samples.push({ scenario, metric, ms });
  console.log(`  ${metric.padEnd(38)} ${fmt(ms).padStart(8)} ms`);
}

async function captureStartupTrace(player: Page, scenario: string): Promise<void> {
  const trace = await player.evaluate(() => ({
    timeOrigin: performance.timeOrigin,
    resources: performance
      .getEntriesByType("resource")
      .filter(
        (entry) =>
          new URL(entry.name).origin === location.origin && /\.(js|css)(\?|$)/.test(entry.name),
      )
      .map((entry) => ({
        name: new URL(entry.name).pathname,
        startTime: entry.startTime,
        responseEnd: (entry as PerformanceResourceTiming).responseEnd,
        duration: entry.duration,
      })),
    paints: performance
      .getEntriesByType("paint")
      .map(({ name, startTime }) => ({ name, startTime })),
    marks: performance
      .getEntriesByType("mark")
      .filter((entry) => entry.name.startsWith("startup:") || entry.name.startsWith("player:"))
      .map(({ name, startTime }) => ({ name, startTime })),
    measures: performance
      .getEntriesByType("measure")
      .filter((entry) => entry.name.startsWith("player:"))
      .map((entry) => ({
        name: entry.name,
        startTime: entry.startTime,
        duration: entry.duration,
        detail: (entry as PerformanceMeasure).detail as unknown,
      })),
  }));
  startupTraces.push({ scenario, ...trace });

  for (const entry of trace.measures) record(scenario, `${entry.name} duration`, entry.duration);
  const diagnostics = await invoke<PlayerDiagnostics>(player, "player_diagnostics");
  nativeStartupTraces.push({ scenario, diagnostics });

  for (const [milestone, elapsed] of Object.entries(diagnostics.startup)) {
    if (elapsed !== null) record(scenario, `native preparation: ${milestone}`, elapsed);
  }
}

async function timed<T>(run: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const started = now();
  const value = await run();

  return { value, ms: now() - started };
}

async function until(
  started: number,
  probe: () => Promise<boolean>,
  timeoutMs = TIMEOUT_MS,
  interval = 10,
): Promise<number> {
  const deadline = now() + timeoutMs;

  while (now() < deadline) {
    const hit = await probe().catch(() => false);

    if (hit) return now() - started;
    await sleep(interval);
  }

  return -1;
}

function playerPages(browser: Browser): Page[] {
  const pages: Page[] = [];

  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      if (page.url().includes("/player-window")) pages.push(page);
    }
  }

  return pages;
}

async function waitForPlayer(
  browser: Browser,
  timeoutMs = TIMEOUT_MS,
): Promise<{ page: Page; ms: number }> {
  const started = now();

  while (now() - started < timeoutMs) {
    const [page] = playerPages(browser);

    if (page) return { page, ms: now() - started };
    await sleep(15);
  }

  throw new Error(`the player window did not appear within ${timeoutMs}ms`);
}

async function closePlayer(browser: Browser): Promise<void> {
  const [page] = playerPages(browser);

  if (!page) return;
  await invoke(page, "player_close_window").catch(() => undefined);
  const started = now();

  while (now() - started < 15000) {
    if (playerPages(browser).length === 0) return;
    await sleep(50);
  }

  throw new Error("the player window did not close");
}

async function prop<T>(
  page: Page,
  name: string,
  format: "double" | "flag" | "int64" | "string",
): Promise<T | null> {
  const [value, error] = await attempt(
    invoke<T | null>(page, "player_get_property", { name, format }),
  );

  return error ? null : value;
}

async function videoWidth(page: Page): Promise<number | null> {
  const width = await prop<number>(page, "width", "int64");

  if (typeof width === "number") return width;

  return prop<number>(page, "video-params/w", "int64");
}

async function hasDuration(page: Page): Promise<boolean> {
  const duration = await prop<number>(page, "duration", "double");

  return typeof duration === "number" && duration > 0;
}

async function hasVideo(page: Page): Promise<boolean> {
  const width = await videoWidth(page);

  return typeof width === "number" && width > 0;
}

async function timePos(page: Page): Promise<number> {
  const value = await prop<number>(page, "time-pos", "double");

  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

interface DropdownLabels {
  labels: string[];
}

async function dropdownLabels(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    return [...document.querySelectorAll(selector)].map(
      (node) => node.getAttribute("aria-label") ?? "",
    );
  }, DROPDOWN);
}

async function mounted(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const root = document.querySelector("#root");
    const count = root ? root.childElementCount : document.body.childElementCount;

    return count > 0;
  });
}

async function tracksInUi(page: Page): Promise<boolean> {
  return page.evaluate((selector) => document.querySelectorAll(selector).length >= 2, DROPDOWN);
}

async function trackLabels(page: Page): Promise<DropdownLabels> {
  return { labels: await dropdownLabels(page) };
}

async function labelsChanged(page: Page, before: DropdownLabels): Promise<boolean> {
  const after = await dropdownLabels(page).catch(() => before.labels);

  return after.some((label, index) => label !== before.labels[index]);
}

async function trackIds(player: Page, property: "aid" | "sid", max = 16): Promise<number[]> {
  const ids: number[] = [];

  for (let id = 1; id <= max; id++) {
    const [, setError] = await attempt(
      invoke(player, "player_set_property", { name: property, value: String(id) }),
    );

    if (setError) continue;
    const applied = await prop<string>(player, property, "string");

    if (applied === String(id)) ids.push(id);
  }

  return ids;
}

interface LocalOpenResult {
  page: Page;
}

async function armScreenProbe(includeExisting = false) {
  if (process.env.BENCH_SCREEN_CONTROL !== "1") return null;
  const appPid = Number(process.env.BENCH_APP_PID);

  if (!Number.isInteger(appPid) || appPid <= 0) throw new Error("BENCH_APP_PID is required");
  const signal = `${reportPath}.screen-${Date.now()}`;
  const child = spawn(
    "powershell",
    [
      "-NoProfile",
      "-File",
      resolve("scripts/e2e/player-screen.ps1"),
      "-AppPid",
      String(appPid),
      "-Signal",
      signal,
      ...(includeExisting ? ["-IncludeExisting"] : []),
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  const completion = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });

  const [armedProbe, armError] = await attempt(
    (async () => {
      const armed = await until(now(), async () => existsSync(`${signal}.armed`), 30_000);

      if (armed < 0) throw new Error("Screen probe did not arm");

      return { signal, child, completion };
    })(),
  );

  if (armError) {
    stopProcessTree(child);
    throw armError;
  }

  return armedProbe;
}

const ScreenProbeSchema = z.object({
  samples: z.tuple([
    z.object({ screenMagentaSeen: z.literal(true), observedMs: z.number().check(z.minimum(0)) }),
  ]),
});

async function collectScreenProbe(
  probe: NonNullable<Awaited<ReturnType<typeof armScreenProbe>>>,
  label: string,
) {
  if ((await probe.completion) !== 0) throw new Error("Screen control frame was not detected");
  const result: unknown = JSON.parse(
    readFileSync(`${probe.signal}.result.json`, "utf-8").replace(/^\uFEFF/, ""),
  );
  const sample = ScreenProbeSchema.parse(result).samples[0];
  record(label, "signal receipt to screen control frame (upper bound)", sample.observedMs);
}

async function openLocalCold(
  browser: Browser,
  main: Page,
  files: string[],
  label: string,
): Promise<LocalOpenResult> {
  await closePlayer(browser);
  await sleep(250);
  const screen = await armScreenProbe();

  try {
    const started = now();

    if (screen) writeFileSync(screen.signal, "start");
    const open = await timed(() =>
      invoke(main, "player_open", { files, resume: null, startIndex: 0, watch: null }),
    );
    record(label, "IPC player_open", open.ms);
    const found = await waitForPlayer(browser);
    record(label, "window detected after open", now() - started);
    const player = found.page;
    record(label, "UI плеера смонтирован", await until(started, () => mounted(player), 30000, 15));
    record(
      label,
      "mpv инициализирован",
      await until(started, async () => (await prop<number>(player, "volume", "double")) !== null),
    );
    record(
      label,
      "файл принят (mpv path)",
      await until(started, async () =>
        samePath(await prop<string>(player, "path", "string"), files[0]),
      ),
    );
    record(label, "демукс: длительность", await until(started, () => hasDuration(player)));
    record(label, "video metadata available", await until(started, () => hasVideo(player)));
    record(
      label,
      "video output configured (not first-frame evidence)",
      await until(
        started,
        async () => (await prop<boolean>(player, "vo-configured", "flag")) === true,
      ),
    );
    record(label, "дорожки в UI", await until(started, () => tracksInUi(player), 30000, 15));

    record(
      label,
      "controls enabled",
      await until(started, () =>
        player.evaluate(() => {
          const controls = document.querySelector<HTMLFieldSetElement>("[data-player-controls]");

          return controls !== null && !controls.disabled;
        }),
      ),
    );
    await captureStartupTrace(player, label);

    if (screen) await collectScreenProbe(screen, label);
    writeTimingReport();

    return { page: player };
  } finally {
    if (screen && screen.child.exitCode === null) stopProcessTree(screen.child);
  }
}

async function openLocalWarm(
  main: Page,
  player: Page,
  files: string[],
  label: string,
): Promise<void> {
  const started = now();
  const open = await timed(() =>
    invoke(main, "player_open", { files, resume: null, startIndex: 0, watch: null }),
  );
  record(label, "IPC player_open (окно живо)", open.ms);
  record(
    label,
    "файл подхвачен (mpv path)",
    await until(started, async () =>
      samePath(await prop<string>(player, "path", "string"), files[0]),
    ),
  );
  record(label, "демукс: длительность", await until(started, () => hasDuration(player)));
  record(label, "video metadata available", await until(started, () => hasVideo(player)));
}

async function playlistNext(player: Page, nextPath: string, label: string): Promise<void> {
  const started = now();
  const call = await timed(() =>
    invoke(player, "player_command", { name: "playlist-next", args: [] }),
  );
  record(label, "IPC playlist-next", call.ms);
  record(
    label,
    "новый файл активен",
    await until(started, async () =>
      samePath(await prop<string>(player, "path", "string"), nextPath),
    ),
  );
  record(label, "демукс: длительность", await until(started, () => hasDuration(player)));
  record(label, "video metadata available", await until(started, () => hasVideo(player)));
}

async function trackSwitch(
  player: Page,
  property: "aid" | "sid",
  id: number,
  label: string,
): Promise<void> {
  const before = await trackLabels(player);
  const started = now();
  const call = await timed(() =>
    invoke(player, "player_set_property", { name: property, value: String(id) }),
  );
  record(label, `IPC ${property} → ${id}`, call.ms);
  record(
    label,
    "UI показал дорожку",
    await until(started, () => labelsChanged(player, before), 3000),
  );
}

interface AnimeLibAnime {
  id: string;
  title: string;
  slugUrl: string;
  anilistId?: number | null;
}

interface AnimeLibEpisode {
  id: string;
  number: number;
  title?: string | null;
}

interface AnimeLibVariant {
  id: string;
  name: string;
  language?: string | null;
  separateStream: boolean;
  player: string;
  sourceUrl: string;
}

interface StreamSource {
  quality: string;
  label: string;
  url: string;
  type: string;
  headers?: Record<string, string> | null;
}

interface Chain {
  anime: AnimeLibAnime;
  episode: AnimeLibEpisode;
  variants: AnimeLibVariant[];
  variant: AnimeLibVariant;
  sources: StreamSource[];
}

function variantKey(variant: AnimeLibVariant): string {
  return `${variant.player}:${variant.id}`;
}

function nativeFirst(variants: AnimeLibVariant[]): AnimeLibVariant[] {
  return [...variants].sort(
    (left, right) => Number(right.player === "Animelib") - Number(left.player === "Animelib"),
  );
}

async function catalogChain(main: Page, slug: string | undefined, label: string): Promise<Chain> {
  const steps: [string, number][] = [];
  const search = await timed(() =>
    invoke<{ items: AnimeLibAnime[] }>(main, "anime_lib_search", {
      input: { query: "", page: 1 },
    }),
  );
  steps.push(["поиск каталога", search.ms]);
  const hit = slug
    ? search.value.items.find((item) => item.slugUrl === slug)
    : search.value.items[0];

  if (!hit) throw new Error(`no catalog title matched ${slug ?? "the first page"}`);

  const title = await timed(() =>
    invoke<{ anime: AnimeLibAnime; episodes: AnimeLibEpisode[] }>(main, "anime_lib_title", {
      input: { slug: hit.slugUrl },
    }),
  );
  steps.push(["карточка + эпизоды", title.ms]);
  const episode = title.value.episodes[0];

  if (!episode) throw new Error(`${hit.title} returned no episodes`);

  const players = await timed(() =>
    invoke<AnimeLibVariant[]>(main, "anime_lib_players", { input: { episodeId: episode.id } }),
  );
  steps.push(["озвучки (players)", players.ms]);

  if (players.value.length === 0) throw new Error(`${hit.title} has no voice-overs`);

  let variant: AnimeLibVariant | null = null;
  let sources: StreamSource[] = [];
  let resolveMs = 0;

  for (const candidate of nativeFirst(players.value).slice(0, 4)) {
    const resolve = await timed(() =>
      invoke<StreamSource[]>(main, "anime_lib_stream_sources", {
        input: { episodeId: episode.id, variantId: variantKey(candidate) },
      }),
    );

    if (resolve.value.length > 0) {
      variant = candidate;
      sources = resolve.value;
      resolveMs = resolve.ms;
      break;
    }
  }

  if (!variant) throw new Error(`${hit.title} resolved no playable sources`);
  steps.push([`источники (${variant.player})`, resolveMs]);

  for (const [name, ms] of steps) record(label, name, ms);
  const total = steps.reduce((sum, [, ms]) => sum + ms, 0);
  record(label, "итого каталог", total);

  return { anime: title.value.anime, episode, variants: players.value, variant, sources };
}

function buildStream(
  chain: Chain,
  variant: AnimeLibVariant,
  sources: StreamSource[],
  extra: { url: string; quality: string; resume?: number },
): Record<string, unknown> {
  const source = sources.find((row) => row.url === extra.url) ?? sources[0];

  return {
    sourceId: "animelib",
    sourceName: "AnimeLib",
    mediaId: chain.anime.id,
    mediaTitle: chain.anime.title,
    episodeId: chain.episode.id,
    episodeNumber: chain.episode.number,
    episodeTitle: chain.episode.title ?? "",
    anilistId: chain.anime.anilistId ?? undefined,
    watchKey: `stream:animelib:${chain.anime.id}:${chain.episode.id}`,
    headers: source?.headers ?? {},
    paused: true,
    quality: extra.quality,
    variantId: variantKey(variant),
    sources: sources.map((row) => ({
      url: row.url,
      type: row.type,
      quality: row.quality,
      label: row.label,
    })),
    variants: chain.variants.map((row) => ({
      id: row.id,
      name: row.name,
      language: row.language ?? undefined,
      separateStream: row.separateStream,
      player: row.player,
      sourceUrl: row.sourceUrl,
    })),
    mediaUrl: extra.url,
    resume: extra.resume,
  };
}

async function openStreamCold(
  main: Page,
  browser: Browser,
  stream: unknown,
  url: string,
  label: string,
) {
  await closePlayer(browser);
  await sleep(250);
  const started = now();
  const open = await timed(() => invoke(main, "player_open_stream", { stream }));
  record(label, "IPC player_open_stream", open.ms);
  const found = await waitForPlayer(browser);
  record(label, "window detected after open", now() - started);
  const player = found.page;
  record(
    label,
    "mpv инициализирован",
    await until(started, async () => (await prop<number>(player, "volume", "double")) !== null),
  );
  record(
    label,
    "поток принят (mpv path)",
    await until(
      started,
      async () => (await prop<string>(player, "path", "string")) === url,
      TIMEOUT_MS,
    ),
  );
  record(label, "демукс: длительность", await until(started, () => hasDuration(player)));
  record(label, "video metadata available", await until(started, () => hasVideo(player)));
  record(
    label,
    "video output configured (not first-frame evidence)",
    await until(
      started,
      async () => (await prop<boolean>(player, "vo-configured", "flag")) === true,
    ),
  );

  return player;
}

async function switchStream(
  main: Page,
  player: Page,
  stream: unknown,
  url: string,
  label: string,
): Promise<void> {
  const started = now();
  const open = await timed(() => invoke(main, "player_open_stream", { stream }));
  record(label, "IPC player_open_stream", open.ms);
  record(
    label,
    "поток принят (mpv path)",
    await until(started, async () => (await prop<string>(player, "path", "string")) === url),
  );
  record(label, "демукс: длительность", await until(started, () => hasDuration(player)));
  record(label, "video metadata available", await until(started, () => hasVideo(player)));
}

async function sleepUntilPageGone(): Promise<void> {
  await sleep(150);
}

async function localRuns(browser: Browser, main: Page): Promise<void> {
  for (let run = 1; run <= RUNS; run++) {
    const label = `local: cold player (${run}/${RUNS})`;
    console.log(`\n[local] ${label}`);
    let player: Page;

    const [cold, coldError] = await attempt(openLocalCold(browser, main, LOCAL_PLAYLIST, label));

    if (coldError) {
      failures.push(`${label}: ${String(coldError)}`);
      console.log(`  FAILED: ${String(coldError)}`);
      continue;
    }

    player = cold.page;

    const [, playlistError] = await attempt(
      playlistNext(player, LOCAL_PLAYLIST[1] ?? "", `локальный: смена файла в очереди (${run})`),
    );

    if (playlistError) failures.push(`playlist-next ${run}: ${String(playlistError)}`);

    for (const [file, name] of [
      [BDRIP, "HEVC corpus"],
      [REMUX, "multi-track corpus"],
    ]) {
      const [, warmError] = await attempt(
        openLocalWarm(main, player, [file], `локальный: файл ${name} (${run})`),
      );

      if (warmError) failures.push(`warm ${name} ${run}: ${String(warmError)}`);
    }

    if (!SKIP_TRACKS) {
      const [, tracksError] = await attempt(
        (async () => {
          const audioIds = await trackIds(player, "aid");
          const subIds = await trackIds(player, "sid");

          if (audioIds.length < 2) failures.push(`remux run ${run}: fewer than two audio tracks`);

          for (const id of audioIds.slice(0, 3)) {
            await trackSwitch(player, "aid", id, `локальный: аудиодорожка ${id} (${run})`);
          }

          for (const id of subIds.slice(0, 2)) {
            await trackSwitch(player, "sid", id, `локальный: субдорожка ${id} (${run})`);
          }

          if (subIds.length > 0) {
            await trackSwitch(player, "sid", 0, `локальный: субтитры выкл (${run})`);
          }
        })(),
      );

      if (tracksError) failures.push(`tracks ${run}: ${String(tracksError)}`);
    }

    await closePlayer(browser);
    await sleepUntilPageGone();
  }
}

async function collectStreamChains(main: Page): Promise<Chain[]> {
  const chains: Chain[] = [];

  for (let attemptIndex = 0; attemptIndex < 8 && chains.length < 2; attemptIndex++) {
    const [search, searchError] = await attempt(
      invoke<{ items: AnimeLibAnime[] }>(main, "anime_lib_search", {
        input: { query: attemptIndex === 0 ? STREAM_QUERY : "", page: 1 },
      }),
    );

    if (searchError) {
      console.log(`  skip title: ${String(searchError)}`);

      continue;
    }

    const candidate = search.items[attemptIndex === 0 ? 0 : attemptIndex] ?? search.items[0];

    if (!candidate) break;

    if (chains.some((chain) => chain.anime.id === candidate.id)) continue;
    const [chain, chainError] = await attempt(
      catalogChain(main, candidate.slugUrl, `каталог: ${candidate.title}`),
    );

    if (chainError) {
      console.log(`  skip title: ${String(chainError)}`);

      continue;
    }

    chains.push(chain);
  }

  return chains;
}

async function streamRuns(browser: Browser, main: Page): Promise<void> {
  const started = now();
  const chains = await collectStreamChains(main);
  record("каталог: два тайтла подряд", "итого на поиск двух тайтлов", now() - started);

  if (chains.length === 0) {
    failures.push("stream: no playable AnimeLib title resolved");

    return;
  }

  const chain = chains[0];

  if (!chain) return;
  const primary = bestSource(chain.sources);

  if (!primary) return;

  for (let run = 1; run <= RUNS; run++) {
    const label = `стрим: холодный старт ${chain.anime.title} (${run}/${RUNS})`;
    console.log(`\n[stream] ${label}`);
    let player: Page;

    const [streamPlayer, streamError] = await attempt(
      openStreamCold(
        main,
        browser,
        buildStream(chain, chain.variant, chain.sources, {
          url: primary.url,
          quality: primary.label,
        }),
        primary.url,
        label,
      ),
    );

    if (streamError) {
      failures.push(`${label}: ${String(streamError)}`);
      console.log(`  FAILED: ${String(streamError)}`);
      continue;
    }

    player = streamPlayer;

    const other =
      chain.sources.find((row) => row.label === "1080p" && row.label !== primary.label) ??
      chain.sources.find((row) => row.label !== primary.label);

    if (other) {
      const [, qualityError] = await attempt(
        switchStream(
          main,
          player,
          buildStream(chain, chain.variant, chain.sources, {
            url: other.url,
            quality: other.label,
            resume: await timePos(player),
          }),
          other.url,
          `стрим: смена качества ${primary.label} → ${other.label} (${run})`,
        ),
      );

      if (qualityError) failures.push(`quality ${run}: ${String(qualityError)}`);
    }

    if (chain.variants.length > 1) {
      const otherVariant = nativeFirst(chain.variants).find(
        (row) => variantKey(row) !== variantKey(chain.variant),
      );

      if (otherVariant) {
        const [, voiceError] = await attempt(
          (async () => {
            const resolved = await timed(() =>
              invoke<StreamSource[]>(main, "anime_lib_stream_sources", {
                input: {
                  episodeId: chain.episode.id,
                  variantId: variantKey(otherVariant),
                },
              }),
            );
            record(`стрим: смена озвучки (${run})`, "резолв источников", resolved.ms);
            const source = resolved.value[0];

            if (source) {
              await switchStream(
                main,
                player,
                buildStream(chain, otherVariant, resolved.value, {
                  url: source.url,
                  quality: source.label,
                  resume: await timePos(player),
                }),
                source.url,
                `стрим: смена озвучки (${run})`,
              );
            } else {
              failures.push(`voice ${run}: the other voice-over resolved no sources`);
            }
          })(),
        );

        if (voiceError) failures.push(`voice ${run}: ${String(voiceError)}`);
      }
    }

    const [, nextError] = await attempt(
      (async () => {
        const episodes = await timed(() =>
          invoke<AnimeLibEpisode[]>(main, "anime_lib_episodes", {
            input: { animeId: chain.anime.id },
          }),
        );
        record(`стрим: следующий эпизод (${run})`, "список эпизодов", episodes.ms);
        const next = episodes.value.find((row) => row.number > chain.episode.number);

        if (next) {
          const players = await timed(() =>
            invoke<AnimeLibVariant[]>(main, "anime_lib_players", { input: { episodeId: next.id } }),
          );
          record(`стрим: следующий эпизод (${run})`, "озвучки эпизода", players.ms);
          const variant = nativeFirst(players.value)[0];

          if (variant) {
            const resolved = await timed(() =>
              invoke<StreamSource[]>(main, "anime_lib_stream_sources", {
                input: { episodeId: next.id, variantId: variantKey(variant) },
              }),
            );
            record(`стрим: следующий эпизод (${run})`, "резолв источников", resolved.ms);
            const source = resolved.value[0];

            if (source) {
              await switchStream(
                main,
                player,
                buildStream({ ...chain, episode: next }, variant, resolved.value, {
                  url: source.url,
                  quality: source.label,
                }),
                source.url,
                `стрим: следующий эпизод (${run})`,
              );
            }
          }
        }
      })(),
    );

    if (nextError) failures.push(`next episode ${run}: ${String(nextError)}`);

    await closePlayer(browser);
    await sleepUntilPageGone();
  }
}

async function warmRuns(browser: Browser, main: Page): Promise<void> {
  for (let run = 1; run <= RUNS; run++) {
    const label = `тёплый старт (prewarm → клик, ${run}/${RUNS})`;
    console.log(`\n[warm] ${label}`);
    await closePlayer(browser);
    await sleep(250);
    const started = now();

    const screenState: { screen: Awaited<ReturnType<typeof armScreenProbe>> } = {
      screen: null,
    };

    const [, warmError] = await attempt(
      (async () => {
        const prewarm = await timed(() => invoke(main, "player_prewarm"));
        record(label, "IPC player_prewarm", prewarm.ms);
        const found = await waitForPlayer(browser);
        record(label, "prewarm: window detected", now() - started);
        record(
          label,
          "prewarm: mpv готов",
          await until(
            started,
            async () => (await prop<number>(found.page, "volume", "double")) !== null,
          ),
        );
        screenState.screen = await armScreenProbe(true);
        const click = now();

        if (screenState.screen) writeFileSync(screenState.screen.signal, "start");
        const open = await timed(() =>
          invoke(main, "player_open", {
            files: LOCAL_PLAYLIST,
            resume: null,
            startIndex: 0,
            watch: null,
          }),
        );
        record(label, "клик: IPC player_open", open.ms);
        record(
          label,
          "клик → файл подхвачен",
          await until(click, async () =>
            samePath(await prop<string>(found.page, "path", "string"), LOCAL_PLAYLIST[0]),
          ),
        );
        record(label, "клик → демукс", await until(click, () => hasDuration(found.page)));
        record(label, "click to video metadata", await until(click, () => hasVideo(found.page)));
        record(
          label,
          "click to controls enabled",
          await until(click, () =>
            found.page.evaluate(() => {
              const controls =
                document.querySelector<HTMLFieldSetElement>("[data-player-controls]");

              return controls !== null && !controls.disabled;
            }),
          ),
        );
        await captureStartupTrace(found.page, label);

        if (screenState.screen) await collectScreenProbe(screenState.screen, label);
      })(),
    );

    if (warmError) {
      failures.push(`${label}: ${String(warmError)}`);
      console.log(`  FAILED: ${String(warmError)}`);
    }

    if (screenState.screen && screenState.screen.child.exitCode === null) {
      stopProcessTree(screenState.screen.child);
    }
  }
}

function printTable(): void {
  const groups = new Map<string, Map<string, number[]>>();
  const order: string[] = [];

  for (const sample of samples) {
    if (!groups.has(sample.scenario)) {
      groups.set(sample.scenario, new Map());
      order.push(sample.scenario);
    }

    const metrics = groups.get(sample.scenario);

    if (!metrics) continue;
    const values = metrics.get(sample.metric) ?? [];
    values.push(sample.ms);
    metrics.set(sample.metric, values);
  }

  console.log("\n\n## Результаты\n");
  console.log("| Сценарий | Шаг | n | min | p50 | max |");
  console.log("| --- | --- | --- | --- | --- | --- |");

  for (const scenario of order) {
    const metrics = groups.get(scenario);

    if (!metrics) continue;

    for (const [metric, values] of metrics) {
      console.log(
        `| ${scenario} | ${metric} | ${values.length} | ${fmt(Math.min(...values))} | ${fmt(
          percentile(values, 0.5),
        )} | ${fmt(Math.max(...values))} |`,
      );
    }
  }

  if (failures.length > 0) {
    console.log("\n## Не измерилось\n");

    for (const failure of failures) console.log(`- ${failure}`);
  }
}

async function main(): Promise<void> {
  const browser = await connectCdp(120_000);

  try {
    const main = await mainWindow(browser);
    await waitForReady(main);

    if (WARM) await warmRuns(browser, main);

    if (!SKIP_LOCAL && !WARM) await localRuns(browser, main);

    if (!SKIP_STREAM && !WARM) await streamRuns(browser, main);
  } finally {
    await closePlayer(browser);
    await browser.close();
    writeTimingReport();
  }

  printTable();
  console.log(`Report: ${reportPath}`);

  if (failures.length > 0) process.exitCode = 1;
}

await main();
