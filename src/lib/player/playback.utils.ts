import { PLAYER_HOTKEYS } from "@/config/settings/keybinds.config";
import { humanizeChord, parseChord } from "@/lib/core/hotkeys/chord.hotkeys.utils";
import { resolveKeybinds } from "@/lib/search/resolve.hotkeys.utils";
import { fileNameFromPath, isTrackFileName } from "@hullperse/hp_utils/media/parse";
import { attempt } from "@hullperse/hp_utils/attempt";
import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import { VideoCardInfoSchema, WatchStateSchema } from "@/schemas/player.schema";
import { clamp } from "@hullperse/hp_utils/math";
import { joinMediaPath } from "@/lib/player/media.utils";
import { translate } from "@/lib/locale/i18n.utils";
import { addNotification } from "@/store/notification.store";
import { playerAtoms } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";
import type { StreamOpen, WatchState } from "@/types/player/video.player";
import type { TorrentPlaylistSource, VideoCardInfo } from "@/types/player/playback";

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

function nativeAppearance() {
  const settings = playerAtoms.settings.get();
  const keys = new Map(
    resolveKeybinds(settingsAtoms.keybindOverrides.get()).map((row) => [row.entry.id, row]),
  );
  const shortcuts = PLAYER_HOTKEYS.flatMap(({ id, chord, repeat, keybindId }) => {
    const row = keys.get(keybindId);
    if (!row) return [];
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
        picture: {
          brightness: clamp(Math.round(settings.brightness - 100), -100, 100),
          contrast: clamp(Math.round(settings.contrast - 100), -100, 100),
          saturation: clamp(Math.round(settings.saturation - 100), -100, 100),
          hue: clamp(Math.round(settings.hue), -100, 100),
          deband: settings.deband,
          targetPrim: settings.targetPrim,
          targetTrc: settings.targetTrc,
          targetPeak:
            settings.toneMap === "manual"
              ? Math.round(clamp(settings.targetPeak, 100, 10_000))
              : undefined,
          hdrComputePeak: settings.hdrComputePeak,
        },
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
  const { mediaEntries } = await import("@/store/media.store");
  const legacyFiles = mediaEntries.get().map((entry) => ({
    path: entry.path,
    position: entry.position,
    duration: entry.duration,
    audioId: entry.audioTrack,
    subtitleId: typeof entry.subtitleTrack === "number" ? entry.subtitleTrack : undefined,
    audioKey: entry.audioTrackKey,
    subtitleKey: entry.subtitleTrackKey,
    subtitlesOff: entry.subtitleTrack === "no",
    audioDelay: entry.audioOffset,
    subtitleDelay: entry.subOffset,
  }));
  const [, error] = await attempt(
    invokeTyped("player_open_native_local", {
      path,
      queue,
      torrent,
      appearance: {
        ...nativeAppearance(),
        legacyFiles,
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
  await invokeTyped("player_open_native_catalog", {
    stream,
    appearance: nativeAppearance(),
  });
}

export async function openMediaUrl(url: string): Promise<void> {
  await invokeTyped("player_open_native_url", {
    url,
    appearance: nativeAppearance(),
  });
}

export async function loadWatch(path: string): Promise<WatchState | null> {
  return invokeValidated<WatchState | null>("player_load_watch", WatchStateSchema, { path });
}

export async function readVideoCard(path: string): Promise<VideoCardInfo> {
  return invokeValidated("get_video_card", VideoCardInfoSchema, { path });
}
