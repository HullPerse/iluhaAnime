import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectCdp, E2E_IDENTIFIER, invoke, mainPage, sleep, waitForReady } from "./cdp";
import { ensureCdpFree, launchOptimizedTauri, stopProcessTree } from "./harness";

// Isolated Windows SMTC smoke test for the native GPUI player.
// Run from the repo root after building target-e2e/release/iluhaAnime.exe:
//   bun scripts/e2e/smtc.probe.ts

const repoRoot = process.cwd();
const script = join(repoRoot, "scripts", "e2e", "smtc-session.ps1");
const out = mkdtempSync(join(tmpdir(), "iluha-smtc-smoke-"));
console.log(out);
process.env.TEMP = out;
process.env.TMP = out;
process.env.WEBVIEW2_USER_DATA_FOLDER = join(out, "webview");

const queueDir = join(out, "queue");
const otherDir = join(out, "other");
mkdirSync(queueDir);
mkdirSync(otherDir);
const first = join(queueDir, "Frieren S01E01.mkv");
const second = join(queueDir, "Frieren S01E02.mkv");
const third = join(otherDir, "Other Show S02E03.mkv");
const fourth = join(otherDir, "Opt Out S01E04.mkv");

function makeClip(path: string, seconds = 12) {
  const result = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      `color=c=black:s=320x240:r=24:d=${seconds}`,
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=44100:cl=mono",
      "-t",
      String(seconds),
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      path,
    ],
    { encoding: "utf-8", windowsHide: true },
  );
  if (result.status !== 0) {
    throw new Error(`ffmpeg fixture generation failed: ${result.stderr || result.stdout}`);
  }
}

makeClip(first);
makeClip(second);
makeClip(third);
makeClip(fourth);

type Timeline = {
  start: number;
  end: number;
  minSeek: number;
  maxSeek: number;
  position: number;
};
type Controls = {
  play: boolean;
  pause: boolean;
  next: boolean;
  previous: boolean;
  fastForward: boolean;
  rewind: boolean;
  position: boolean;
};
type Session = {
  aumid: string;
  status: string;
  title: string;
  subtitle: string;
  timeline: Timeline;
  controls: Controls;
};
type Inspection = { count: number; sessions: Session[] };

function powershell(args: string[]): string {
  const result = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args],
    { encoding: "utf-8", windowsHide: true },
  );
  if (result.status !== 0) {
    throw new Error(`SMTC helper failed (${args.join(" ")}): ${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

function inspect(): Inspection {
  return JSON.parse(powershell(["-Action", "inspect"])) as Inspection;
}

function action(
  name: "pause" | "play" | "toggle" | "next" | "previous" | "seek" | "absent",
  seconds?: number,
) {
  const args = ["-Action", name];
  if (seconds !== undefined) args.push("-Seconds", String(seconds));
  return powershell(args);
}

let appPid = 0;
function openNative(
  main: Awaited<ReturnType<typeof mainPage>>,
  command: string,
  args: Record<string, unknown>,
) {
  let error: string | null = null;
  let closed = false;
  const done = invoke(main, command, args).then(
    () => {
      closed = true;
      return null;
    },
    (reason) => {
      error = String(reason);
      closed = true;
      return error;
    },
  );
  return {
    done,
    error: () => error,
    closed: () => closed,
  };
}

function gpuiWindows(): number[] {
  if (!appPid) return [];
  const parsed = JSON.parse(powershell(["-Action", "windows", "-ProcessId", String(appPid)])) as {
    count: number;
    handles?: number[];
  };
  return parsed.handles ?? [];
}

function closePlayerWindow() {
  powershell(["-Action", "close", "-ProcessId", String(appPid)]);
}

async function wait<T>(
  label: string,
  value: () => T | undefined | false | Promise<T | undefined | false>,
  timeout = 20_000,
): Promise<T> {
  const until = performance.now() + timeout;
  do {
    const next = await value();
    if (next != null && next !== false) return next;
    await sleep(150);
  } while (performance.now() < until);
  throw new Error(`Timed out: ${label}`);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

let browser: Awaited<ReturnType<typeof connectCdp>> | undefined;
let app: ReturnType<typeof launchOptimizedTauri> | undefined;
let origin: Server | undefined;
let appLog = "";
const results: Record<string, unknown> = {};

async function waitPlaying(label: string, title: string, subtitle: string, end = 12) {
  let last: unknown = null;
  let snapshot: Session;
  try {
    snapshot = await wait(
      label,
      () => {
        const current = inspect();
        last = current;
        if (current.count !== 1) return false;
        const session = current.sessions[0];
        if (
          session.title !== title ||
          session.subtitle !== subtitle ||
          (session.status !== "Playing" && session.status !== "Paused") ||
          Math.abs(session.timeline.end - end) > 1.0 ||
          session.timeline.maxSeek < end - 1.0
        ) {
          return false;
        }
        return session;
      },
      30_000,
    );
  } catch (error) {
    throw new Error(`Timed out: ${label}; last inspection: ${JSON.stringify(last)}`);
  }
  results[label] = { ...snapshot };
  return snapshot;
}

const appearance = {
  pauseOnVideoClick: true,
  parseTitlesPlayer: true,
  eofMode: "none",
  startup: { volume: 0 },
};

try {
  // Loopback HLS fixture for catalog metadata coverage.
  const hlsDir = join(out, "hls");
  mkdirSync(hlsDir);
  const hls = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=320x240:r=24:d=6",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=44100:cl=mono",
      "-t",
      "6",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-f",
      "hls",
      "-hls_time",
      "2",
      "-hls_playlist_type",
      "vod",
      "-hls_segment_filename",
      join(hlsDir, "seg%d.ts"),
      join(hlsDir, "index.m3u8"),
    ],
    { encoding: "utf-8", windowsHide: true },
  );
  if (hls.status !== 0) {
    throw new Error(`ffmpeg HLS fixture generation failed: ${hls.stderr || hls.stdout}`);
  }
  const hlsOrigin = createServer((request, response) => {
    const name = new URL(request.url ?? "/", "http://127.0.0.1").pathname.split("/").at(-1) ?? "";
    const path = join(hlsDir, name);
    if (!name || !existsSync(path)) {
      response.writeHead(404).end("not found");
      return;
    }
    response.writeHead(200, {
      "Content-Type": name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t",
    });
    response.end(readFileSync(path));
  });
  origin = hlsOrigin;
  await new Promise<void>((resolve) => hlsOrigin.listen(0, "127.0.0.1", resolve));
  const address = hlsOrigin.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const hlsUrl = `http://127.0.0.1:${port}/index.m3u8`;

  await ensureCdpFree();
  app = launchOptimizedTauri();
  appPid = app.pid ?? 0;
  writeFileSync(join(out, "app-pid"), String(appPid));
  app.stdout?.on("data", (chunk) => (appLog += chunk.toString()));
  app.stderr?.on("data", (chunk) => (appLog += chunk.toString()));

  browser = await connectCdp(30_000, () => app?.exitCode ?? null);
  const main = await mainPage(browser);
  assert(
    (await invoke<string>(main, "plugin:app|identifier")) === E2E_IDENTIFIER,
    "Wrong app identifier",
  );
  await waitForReady(main);
  await invoke(main, "put_app_cache", {
    namespace: "player",
    key: "native-settings:v1",
    payload: JSON.stringify({ volume: 0, muted: true }),
    ttlSeconds: null,
  });

  // 1. Local queue: parsed episode metadata, status, timeline, capabilities.
  const firstOp = openNative(main, "player_open_native_local", {
    path: first,
    queue: [first, second],
    appearance,
  });
  await wait("first native window", () => {
    if (firstOp.error()) throw new Error(`First native open failed: ${firstOp.error()}`);
    const windows = gpuiWindows();
    return windows.length === 1;
  });
  const initial = await waitPlaying("initial", "Frieren", "Сезон 1, Серия 1");
  assert(initial.status === "Playing", `Expected playing, got ${initial.status}`);
  assert(initial.controls.pause && !initial.controls.play, "Play/pause capability mismatch");
  assert(initial.controls.next && !initial.controls.previous, "Queue neighbor capability mismatch");
  assert(initial.controls.fastForward && initial.controls.rewind, "Seek capability not advertised");
  assert(
    Math.abs(initial.timeline.start) < 0.01 && Math.abs(initial.timeline.minSeek) < 0.01,
    "Timeline start mismatch",
  );
  assert(initial.timeline.position >= 0 && initial.timeline.position <= 12, "Bad initial position");

  // 2. Pause via SMTC, verify state and frozen timeline.
  action("pause");
  const paused = await wait("paused", () => {
    const current = inspect();
    if (current.count !== 1) return false;
    const session = current.sessions[0];
    return session.title === "Frieren" &&
      session.subtitle === "Сезон 1, Серия 1" &&
      session.status === "Paused"
      ? session
      : false;
  });
  assert(paused.controls.play && !paused.controls.pause, "Paused capabilities mismatch");
  const frozenA = paused.timeline.position;
  await sleep(800);
  const frozenB = inspect().sessions[0].timeline.position;
  assert(Math.abs(frozenB - frozenA) < 0.3, `Paused timeline moved: ${frozenA} -> ${frozenB}`);
  results.paused = paused;

  // 3. Seek through SMTC (paused), then resume via SMTC.
  action("seek", 7);
  const seeked = await wait("seeked timeline", () => {
    const current = inspect();
    if (current.count !== 1) return false;
    const session = current.sessions[0];
    return session.title === "Frieren" &&
      session.timeline.position >= 6.4 &&
      session.timeline.position <= 7.8
      ? session
      : false;
  });
  results.seeked = seeked;
  action("play");
  const resumed = await wait("resumed", () => {
    const current = inspect();
    if (current.count !== 1) return false;
    const session = current.sessions[0];
    return session.status === "Playing" && session.title === "Frieren" ? session : false;
  });
  results.resumed = resumed;
  const afterResume = await wait("timeline advances after resume", () => {
    const current = inspect();
    if (current.count !== 1) return false;
    const session = current.sessions[0];
    return session.title === "Frieren" &&
      session.status === "Playing" &&
      session.timeline.position > seeked.timeline.position + 0.4
      ? session
      : false;
  });
  results.afterResume = afterResume;

  // 4. Next/Previous switch queue episodes and update SMTC metadata.
  action("next");
  const next = await waitPlaying("next", "Frieren", "Сезон 1, Серия 2");
  assert(next.controls.previous && !next.controls.next, "Next episode neighbor mismatch");
  assert(
    next.timeline.position < 3.0,
    `Next episode position not reset: ${next.timeline.position}`,
  );
  action("previous");
  const previous = await waitPlaying("previous", "Frieren", "Сезон 1, Серия 1");
  assert(
    previous.controls.next && !previous.controls.previous,
    "Previous episode neighbor mismatch",
  );
  results.next = next;
  results.previous = previous;

  // 5. Replacing the source replaces metadata and tears down the old session.
  const thirdOp = openNative(main, "player_open_native_local", {
    path: third,
    appearance,
  });
  const replaced = await waitPlaying("replacement", "Other Show", "Сезон 2, Серия 3");
  assert((await firstOp.done) === null, "First player did not close during source replacement");
  assert(!replaced.title.includes("Frieren"), "Stale episode metadata after source change");
  assert(inspect().count === 1, "Old SMTC session remained after source replacement");
  results.replacement = replaced;
  await wait("replacement native window", () => gpuiWindows().length === 1);

  // 6. Closing the native window removes the SMTC session.
  closePlayerWindow();
  assert((await thirdOp.done) === null, "Replacement player failed to close");
  await wait(
    "session absent after close",
    () => {
      try {
        action("absent");
        return true;
      } catch {
        return false;
      }
    },
    10_000,
  );
  results.teardown = true;

  // 7. Opt-out at open: the window plays, but no SMTC session is created.
  const optOutOp = openNative(main, "player_open_native_local", {
    path: fourth,
    appearance: { ...appearance, smtcEnabled: false },
  });
  await wait("opt-out native window", () => {
    if (optOutOp.error()) throw new Error(`Opt-out native open failed: ${optOutOp.error()}`);
    return gpuiWindows().length === 1;
  });
  await sleep(1800);
  assert(inspect().count === 0, "SMTC session was created while smtcEnabled=false");
  closePlayerWindow();
  assert((await optOutOp.done) === null, "Opt-out player failed to close");
  action("absent");
  results.optOut = true;

  // 8. Catalog HLS metadata (title + episode title) and teardown.
  const hlsOp = openNative(main, "player_open_native_catalog", {
    appearance,
    stream: {
      sourceId: "local-hls-fixture",
      sourceName: "Loopback",
      mediaId: "99",
      mediaTitle: "Catalog fixture",
      episodeId: "5",
      episodeNumber: 5,
      episodeTitle: "SMTC probe",
      watchKey: `stream:smtc:${Date.now()}`,
      headers: {},
      quality: "240p",
      variantId: "fixture:1",
      mediaUrl: hlsUrl,
      hlsBitrate: 200000,
      paused: false,
      sources: [
        {
          url: hlsUrl,
          type: "hls",
          quality: "240p",
          label: "240p",
          hlsBitrate: 200000,
        },
      ],
      anilistId: 123,
    },
  });
  await wait("HLS native window", () => {
    if (hlsOp.error()) throw new Error(`HLS native open failed: ${hlsOp.error()}`);
    return gpuiWindows().length === 1;
  });
  const hlsSession = await waitPlaying("hls", "Catalog fixture", "Серия: SMTC probe", 6);
  assert(hlsSession.timeline.end > 2, "HLS timeline end missing");
  assert(!hlsSession.controls.next && !hlsSession.controls.previous, "HLS neighbor mismatch");
  results.hls = hlsSession;
  closePlayerWindow();
  assert((await hlsOp.done) === null, "HLS player failed to close");
  await wait(
    "HLS session absent",
    () => {
      try {
        action("absent");
        return true;
      } catch {
        return false;
      }
    },
    10_000,
  );
  results.hlsTeardown = true;
  results.ok = true;
} finally {
  writeFileSync(join(out, "result.json"), JSON.stringify(results, null, 2));
  writeFileSync(join(out, "playback.log"), appLog);
  await browser?.close().catch(() => {});
  if (app) stopProcessTree(app);
  origin?.close();
}

console.log(JSON.stringify(results, null, 2));
