import { PLAYER_HOTKEYS } from "@/config/settings/keybinds.config";
import { humanizeChord, parseChord } from "@/lib/core/hotkeys/chord.hotkeys.utils";
import { resolveKeybinds } from "@/lib/search/resolve.hotkeys.utils";
import { PLAYER_PROFILES } from "@/config/settings/profiles.config";
import { fileNameFromPath, isTrackFileName } from "@hullperse/hp_utils/media/parse";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isFiniteNumber, isNumber, isString } from "@hullperse/hp_utils/is";
import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import {
  MpvDoubleSchema,
  MpvFlagSchema,
  MpvInt64Schema,
  MpvStringSchema,
  PendingOpenSchema,
  PlaybackTracksSchema,
  PlayerInstIdSchema,
  PlaylistEntrySchema,
  VideoCardInfoSchema,
  WatchStateSchema,
} from "@/schemas/player.schema";
import { clamp } from "@hullperse/hp_utils/math";
import { joinMediaPath } from "@/lib/player/media.utils";
import { translate } from "@/lib/locale/i18n.utils";
import { addNotification } from "@/store/notification.store";
import { playerAtoms } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";
import type {
  EndOfFileMode,
  PlayerOpenRequest,
  PlayerProfileId,
  PlayerSettings,
  PlaylistInsert,
  PlaylistWatch,
  SeekMode,
  StreamOpen,
  VideoMarginRatio,
  WatchState,
} from "@/types/player/video.player";
import type {
  FilePlaybackState,
  MpvInitParams,
  PlaylistEntry,
  TorrentPlaylistSource,
  VideoCardInfo,
} from "@/types/player/playback";

const PLAYLIST_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function buildTorrPlaylist(
  files: TorrentPlaylistSource[],
  saveDir: string,
  clickedFullPath: string,
  trackExts?: Set<string>,
  extraFullPaths?: string[],
): { files: string[]; startIndex: number } | null {
  const paths: string[] = [];

  for (const file of files) {
    if (!file.completed || !file.exists) continue;
    const full = file.fullPath ?? joinMediaPath(saveDir, file.name);

    if (trackExts && isTrackFileName(fileNameFromPath(full), trackExts)) continue;
    paths.push(full);
  }

  if (extraFullPaths) {
    for (const full of extraFullPaths) {
      if (trackExts && isTrackFileName(fileNameFromPath(full), trackExts)) continue;
      paths.push(full);
    }
  }

  const deduped = [...new Set(paths)].sort((a, b) => PLAYLIST_COLLATOR.compare(a, b));
  const startIndex = deduped.indexOf(clickedFullPath);

  if (deduped.length === 0 || startIndex === -1) return null;

  return { files: deduped, startIndex };
}

const TIMECODE_INT = /^\d+$/;
const TIMECODE_LAST = /^\d+([.,]\d+)?$/;

export function parseTimecode(value: string): number | null {
  const trimmed = value.trim();

  if (!trimmed) return null;
  const parts = trimmed.split(":");

  if (parts.length > 3) return null;
  const last = parts.at(-1);

  if (!last || !TIMECODE_LAST.test(last)) return null;

  for (const part of parts.slice(0, -1)) {
    if (!TIMECODE_INT.test(part)) return null;
  }

  const numbers = parts.map((part) => Number(part.replace(",", ".")));

  if (numbers.some((part) => !Number.isFinite(part))) return null;
  const ranged = parts.length > 1 ? numbers.slice(-2) : [];

  if (ranged.some((part) => part >= 60)) return null;
  let seconds = 0;

  for (const part of numbers) seconds = seconds * 60 + part;

  return seconds;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function toMpvColor(color: string): string {
  return HEX_COLOR.test(color) ? color : "#ffffff";
}

function withAlpha(color: string, opacity: number): string {
  const alpha = Math.round((clamp(opacity, 0, 100) / 100) * 255)
    .toString(16)
    .padStart(2, "0");

  return `#${alpha}${color.slice(1)}`;
}

export function transformOptions(settings: PlayerSettings): Record<string, unknown> {
  const options: Record<string, unknown> = {};

  options.brightness = clamp(Math.round(settings.brightness - 100), -100, 100);
  options.contrast = clamp(Math.round(settings.contrast - 100), -100, 100);
  options.saturation = clamp(Math.round(settings.saturation - 100), -100, 100);
  options.hue = clamp(Math.round(settings.hue), -100, 100);
  options.deband = settings.deband;

  options["sub-font-size"] = Math.round((settings.subFontSize / 18) * 55);
  options["sub-font"] = settings.subFontFamily;
  options["sub-color"] = toMpvColor(settings.subColor);
  options["sub-back-color"] = withAlpha(toMpvColor(settings.subBgColor), settings.subBgOpacity);
  options["sub-border-style"] = settings.subBgOpacity > 0 ? "background-box" : "outline-and-shadow";
  options["sub-use-margins"] = false;
  options["sub-ass-force-margins"] = false;

  return options;
}

export function buildInitialOptions(params: MpvInitParams): Record<string, unknown> {
  return {
    hwdec: params.hwdec,
    volume: Math.round(clamp(params.volume, 0, 1) * 100),
    mute: false,
    ...transformOptions(params.settings),
  };
}

export function profileOptions(
  profile: PlayerProfileId,
): Record<string, string | number | boolean> {
  return { ...PLAYER_PROFILES[profile].options };
}

export function diffOptions(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> {
  const changed: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(next)) {
    if (!Object.is(previous[name], value)) changed[name] = value;
  }

  return changed;
}

export async function applyProperties(options: Record<string, unknown>): Promise<string[]> {
  const names = Object.keys(options);
  const settled = await Promise.allSettled(
    Object.entries(options).map(([name, value]) =>
      setMpvProperty(name, value)
        .then(() => undefined)
        .catch((error: unknown) => {
          throw new Error(`set ${name} failed: ${String(error)}`);
        }),
    ),
  );
  const failed: string[] = [];
  settled.forEach((result, index) => {
    if (result.status === "rejected") {
      failed.push(names[index]);
      reportBackgroundError("player.settings.property", result.reason);
    }
  });

  return failed;
}

export async function applyPlayerProfile(profile: PlayerProfileId): Promise<void> {
  const readahead = profileOptions(profile)["demuxer-readahead-secs"];
  await invokeTyped("player_set_readahead", {
    seconds: isNumber(readahead) ? readahead : 1,
  });
}

export function hdrOptions(settings: PlayerSettings): Record<string, unknown> {
  if (settings.toneMap === "auto") {
    return {
      "tone-mapping": "auto",
      "target-peak": "auto",
      "hdr-compute-peak": "auto",
    };
  }

  return {
    "tone-mapping": "clip",
    "target-peak": String(clamp(settings.targetPeak, 100, 10_000)),
    "hdr-compute-peak": settings.hdrComputePeak ? "yes" : "no",
  };
}

export function colorOptions(settings: PlayerSettings): Record<string, unknown> {
  return {
    "target-prim": settings.targetPrim,
    "target-trc": settings.targetTrc,
  };
}

export function audioOptions(settings: PlayerSettings): Record<string, unknown> {
  return { af: settings.loudnorm ? "loudnorm" : "", "audio-device": settings.audioDevice };
}

export async function applyBatchProperties(properties: Record<string, unknown>): Promise<void> {
  const entries = Object.entries(properties);
  await invokeTyped("player_apply_batch", {
    properties: entries.map(([name, value]) => [name, value]),
  });
}

export async function openPlayer(
  files: string[],
  resume?: number,
  startIndex?: number,
  watch?: PlaylistWatch,
  initialWatch?: WatchState | null,
): Promise<void> {
  await invokeTyped("player_open", {
    files,
    resume,
    startIndex,
    watch,
    ...(initialWatch === undefined ? {} : { initialWatch }),
  });
}

function nativeAppearance() {
  const settings = playerAtoms.settings.get();
  const keys = new Map(
    resolveKeybinds(settingsAtoms.keybindOverrides.get()).map((row) => [row.entry.id, row]),
  );
  const shortcuts = PLAYER_HOTKEYS.flatMap(({ id, chord, repeat, keybindId }) => {
    const row = keys.get(keybindId);
    if (!row || id === "saveCleanFrame") return [];
    const effective = row.overridden || row.shadowedBy ? row.activeChord : chord;
    const parsed = effective === null ? undefined : parseChord(effective);
    return parsed && effective !== null
      ? [
          {
            ...parsed,
            id,
            hold: repeat === "hold",
            label: translate(row.entry.description),
            display: humanizeChord(effective),
          },
        ]
      : [];
  });
  return {
    shortcuts,
    parseTitlesPlayer: settingsAtoms.parseTitlesPlayer.get(),
    chapterOffset: settings.chapterOffset,
    autoHide: playerAtoms.autoHide.get(),
    loupeEnabled: settings.loupeMode !== "off",
    pauseOnVideoClick: settings.pauseOnVideoClick,
    eofMode: playerAtoms.eofMode.get(),
    startup: {
      volume: playerAtoms.volume.get() * 100,
      decoder: playerAtoms.hwdec.get(),
      exactSeek: playerAtoms.seekMode.get() === "exact",
      alwaysOnTop: playerAtoms.alwaysOnTop.get(),
      output: {
        profile: playerAtoms.profile.get(),
        audioDevice: settings.audioDevice,
        audioLanguage: settings.audioLanguage,
        loudnorm: settings.loudnorm,
        fadeSeconds: settings.fadeSeconds,
        subtitleLanguage: settings.subtitleLanguage,
        subtitleFont: settings.subFontFamily,
        subtitleSize: Math.round(clamp((settings.subFontSize / 18) * 55, 8, 160)),
        subtitleColor: toMpvColor(settings.subColor),
        subtitleBackground: withAlpha(toMpvColor(settings.subBgColor), settings.subBgOpacity),
        subtitleBox: settings.subBgOpacity > 0,
      },
    },
  };
}

export async function openNativeLocal(
  path: string,
  queue?: string[],
  torrent?: { id: number; infoHash: string },
): Promise<void> {
  const playerSettings = playerAtoms.settings.get();
  const { getMediaEntry } = await import("@/store/media.store");
  const legacy = getMediaEntry(path);
  const [, error] = await attempt(
    invokeTyped("player_open_native_local", {
      path,
      queue,
      torrent,
      appearance: {
        ...nativeAppearance(),
        ...(legacy
          ? {
              legacyFile: {
                audioKey: legacy.audioTrackKey,
                subtitleKey: legacy.subtitleTrackKey,
                subtitlesOff: legacy.subtitleTrack === "no",
                audioDelay: legacy.audioOffset,
                subtitleDelay: legacy.subOffset,
              },
            }
          : {}),
        sectionDetection: playerSettings.sectionDetection,
        sectionFilter: playerSettings.sectionFilter,
        videoExtensions: settingsAtoms.videoExtensions.get(),
        sidecars: {
          autoLoadSidecarTracks: settingsAtoms.autoLoadSidecarTracks.get(),
          sidecarScanSubfolders: settingsAtoms.sidecarScanSubfolders.get(),
          audioExtensions: settingsAtoms.audioExtensions.get(),
          subtitleExtensions: settingsAtoms.subtitleExtensions.get(),
        },
      },
    }),
  );
  if (error !== null) {
    addNotification(translate("player.folder.open.failed.player"), "error", error.message);
  }
}

export async function openStream(stream: StreamOpen): Promise<void> {
  await invokeTyped("player_open_stream", { stream });
}

export async function openNativeHlsPreview(stream: StreamOpen): Promise<void> {
  await invokeTyped("player_open_native_hls", {
    stream,
    appearance: nativeAppearance(),
  });
}

export async function openNativeUrlPreview(url: string): Promise<void> {
  await invokeTyped("player_open_native_url", {
    url,
    appearance: nativeAppearance(),
  });
}

export async function prewarmPlayer(): Promise<void> {
  await invokeTyped("player_prewarm");
}

export async function releasePlayerPrewarm(): Promise<boolean> {
  return invokeTyped<boolean>("player_release_prewarm");
}

export async function takePendingOpen(instanceId: number): Promise<PlayerOpenRequest | null> {
  return invokeValidated<PlayerOpenRequest | null>("player_take_pending_open", PendingOpenSchema, {
    instanceId,
  });
}

export async function initPlayer(initialOptions: Record<string, unknown>): Promise<number> {
  return invokeValidated<number>("player_init", PlayerInstIdSchema, { initialOptions });
}

export async function destroyPlayer(): Promise<void> {
  await invokeTyped("player_destroy");
}

export async function closePlayerWindow(): Promise<void> {
  await invokeTyped("player_close_window");
}

export async function loadQueue(
  files: string[],
  resume?: number,
  startIndex?: number,
  requestId?: number,
): Promise<void> {
  await invokeTyped("player_load", { files, resume, startIndex, requestId });
}

async function runMpvCommand(
  name: string,
  args: unknown[] = [],
  expectedPath?: string,
): Promise<void> {
  const [, error] = await attempt(
    invokeTyped("player_command", {
      name,
      args,
      ...(expectedPath === undefined ? {} : { expectedPath }),
    }),
  );

  if (error !== null) {
    reportBackgroundError(`player.command.${name}`, error);
    addNotification(translate("player.media.error.title"), "error", error.message);
    throw error;
  }
}

export async function runPlayerCommand(name: string, args: string[] = []): Promise<void> {
  await runMpvCommand(name, args);
}

export async function playerShaderPath(id: string): Promise<string> {
  return invokeTyped<string>("player_shader_path", { id });
}

export async function setMpvProperty(name: string, value: unknown): Promise<void> {
  const [, error] = await attempt(invokeTyped("player_set_property", { name, value }));

  if (error !== null) {
    reportBackgroundError(`player.property.${name}`, error);
    throw error;
  }
}

async function getMpvProperty(name: string, format: "double" | "int64"): Promise<number | null>;
async function getMpvProperty(name: string, format: "flag"): Promise<boolean | null>;
async function getMpvProperty(name: string, format: "string"): Promise<string | null>;

async function getMpvProperty(
  name: string,
  format: "double" | "flag" | "int64" | "string",
): Promise<string | number | boolean | null> {
  switch (format) {
    case "double": {
      return invokeValidated("player_get_property", MpvDoubleSchema, { name, format });
    }

    case "flag": {
      return invokeValidated("player_get_property", MpvFlagSchema, { name, format });
    }

    case "int64": {
      return invokeValidated("player_get_property", MpvInt64Schema, { name, format });
    }

    case "string": {
      return invokeValidated("player_get_property", MpvStringSchema, { name, format });
    }
  }
}

export async function setVideoMarginRatio(ratio: VideoMarginRatio): Promise<void> {
  await invokeTyped("player_set_video_margin_ratio", {
    bottom: ratio.bottom,
    left: ratio.left,
    right: ratio.right,
    top: ratio.top,
  });
}

export async function setEofMode(mode: EndOfFileMode): Promise<void> {
  await invokeTyped("player_eof_mode", { mode });
}

export async function loadWatch(path: string): Promise<WatchState | null> {
  return invokeValidated<WatchState | null>("player_load_watch", WatchStateSchema, { path });
}

export function seekTo(
  seconds: number,
  mode: SeekMode = "exact",
  expectedPath?: string,
): Promise<void> {
  const precision = mode === "exact" ? "exact" : "keyframes";

  return runMpvCommand("seek", [seconds, `absolute+${precision}`], expectedPath);
}

export function setPaused(paused: boolean): Promise<void> {
  return setMpvProperty("pause", paused);
}

export function setSpeed(speed: number): Promise<void> {
  return setMpvProperty("speed", speed);
}

export function selectTrack(kind: "audio" | "sub", id: number | "no" | "auto"): Promise<void> {
  return setMpvProperty(kind === "audio" ? "aid" : "sid", String(id));
}

export async function applyFileState(
  state: FilePlaybackState,
  expectedPath?: string,
): Promise<void> {
  await invokeTyped("player_apply_file_state", {
    speed: state.speed,
    subDelay: state.subDelay,
    audioDelay: state.audioDelay,
    audioTrack: state.audioTrack ?? null,
    subtitleTrack: state.subtitleTrack ?? null,
    ...(expectedPath === undefined ? {} : { expectedPath }),
  });
}

export async function applyFileTracks(
  state: Pick<FilePlaybackState, "audioTrack" | "subtitleTrack">,
  expectedPath?: string,
  fallbackSubtitlePath?: string,
): Promise<void> {
  await invokeTyped("player_apply_file_tracks", {
    audioTrack: state.audioTrack ?? null,
    subtitleTrack: state.subtitleTrack ?? null,
    ...(expectedPath === undefined ? {} : { expectedPath }),
    ...(fallbackSubtitlePath === undefined ? {} : { fallbackSubtitlePath }),
  });
}

export function playPlaylistIndex(index: number): Promise<void> {
  return runMpvCommand("playlist-play-index", [index]);
}

export function removePlaylistIndex(index: number): Promise<void> {
  return runMpvCommand("playlist-remove", [index]);
}

export function movePlaylistIndex(from: number, to: number): Promise<void> {
  return runMpvCommand("playlist-move", [from, to]);
}

export async function appendFiles(files: string[]): Promise<void> {
  if (files.length === 0) return;
  await invokeTyped("player_append_files", { files, mode: "append-play" });
}

export async function appendFilesQuiet(files: string[]): Promise<void> {
  if (files.length === 0) return;
  await invokeTyped("player_append_files", { files, mode: "append" });
}

export async function insertPlaylistFiles(items: PlaylistInsert[]): Promise<void> {
  if (items.length === 0) return;
  await invokeTyped("player_insert_files", { items });
}

export async function readPlaylistEntries(): Promise<PlaylistEntry[]> {
  return invokeValidated("player_playlist_entries", PlaylistEntrySchema);
}

export async function readVideoCard(path: string): Promise<VideoCardInfo> {
  return invokeValidated("get_video_card", VideoCardInfoSchema, { path });
}

export function startFrameStep(forward: boolean): Promise<void> {
  return runMpvCommand(forward ? "frame-step" : "frame-back-step");
}

export function nextFile(): Promise<void> {
  return runMpvCommand("playlist-next");
}

export function previousFile(): Promise<void> {
  return runMpvCommand("playlist-prev");
}

export function addExternalSubtitle(path: string): Promise<void> {
  return runMpvCommand("sub-add", [path, "select"]);
}

export function addExternalAudio(path: string): Promise<void> {
  return runMpvCommand("audio-add", [path, "select"]);
}

export function addExtSubAuto(path: string, expectedPath?: string): Promise<void> {
  return runMpvCommand("sub-add", [path, "auto"], expectedPath);
}

/** A soft subtitle from a streaming source, with its language shown in mpv. */
export function addStreamSubtitle(
  url: string,
  language: string,
  select: boolean,
  expectedPath?: string,
): Promise<void> {
  const label = language.trim() || "Subtitle";
  const flag = select ? "select" : "auto";

  return runMpvCommand("sub-add", [url, flag, label, label], expectedPath);
}

export function addExternalAudioAuto(path: string, expectedPath?: string): Promise<void> {
  return runMpvCommand("audio-add", [path, "auto"], expectedPath);
}

export async function readPath(): Promise<string> {
  const [value] = await attempt(getMpvProperty("path", "string"));

  return isString(value) ? value : "";
}

/** Read the native track list without depending on the delivery of track events. */
export async function readTracks() {
  const raw: unknown = await invokeTyped("player_get_property", {
    name: "track-list",
    format: "json",
  });
  const value: unknown = isString(raw) ? JSON.parse(raw) : raw;

  return PlaybackTracksSchema.parse(value);
}

export async function readDuration(): Promise<number> {
  const [value] = await attempt(getMpvProperty("duration", "double"));

  return isFiniteNumber(value) ? value : 0;
}

export async function readPlaylistIndex(): Promise<number> {
  const [value] = await attempt(getMpvProperty("playlist-pos", "int64"));

  return isFiniteNumber(value) ? value : -1;
}
