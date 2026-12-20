import { cn } from "cn";

import type { TranslationKey, TranslationVariables } from "@/types/core/i18n";
import type { FilePlaybackState } from "@/types/player/playback";

import type { MediaEntry, MpvTrack } from "@/types/player/videoPlayer";
import type { StreamOpen } from "@/types/player/videoPlayer";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { formatParsedTitle } from "@/lib/player/playerTitle.utils";
import { setPaused } from "@/lib/player/playback.utils";
import type { CursorHiddenState, LoadedPauseState } from "@/types/player/playerChrome";

export const barClass = ({
  position,
  immersive,
  hidden,
}: {
  position: "top" | "bottom";
  immersive: boolean;
  hidden: boolean;
}): string => {
  if (!immersive) return "z-(--z-sticky) shrink-0 bg-primary";

  return cn(
    "bg-primary/90 absolute inset-x-0 z-(--z-sticky) shrink-0 transition-opacity duration-150",
    position === "top" ? "top-0" : "bottom-0",
    hidden && "pointer-events-none opacity-0"
  );
};

export const videoSectionClass = (immersive: boolean): string => {
  if (immersive) return "relative min-h-0 flex-1 overflow-hidden";

  return "relative m-1 min-h-0 flex-1 overflow-hidden windows95-active-border";
};

export const videoSurfaceClass = (
  tracks: readonly Pick<MpvTrack, "type">[],
  fileReady: boolean
): string => {
  const audioOnly =
    fileReady &&
    tracks.some((track) => track.type === "audio") &&
    !tracks.some((track) => track.type === "video");

  return cn("relative min-h-0 flex-1 overflow-hidden", audioOnly && "bg-black");
};

export const navigationAvailability = ({
  stream,
  hasNextEpisode,
  playlistCount,
  playlistIndex,
}: {
  stream: boolean;
  hasNextEpisode: boolean;
  playlistCount: number;
  playlistIndex: number;
}): { hasNext: boolean; hasPrev: boolean } => {
  if (stream) return { hasNext: hasNextEpisode, hasPrev: false };

  return {
    hasNext: playlistCount > 0 && playlistIndex < playlistCount - 1,
    hasPrev: playlistIndex > 0,
  };
};

export const shouldReleaseStreamPin = (state: {
  streamResume: number | null;
  loadingFile: boolean;
  playbackTime: number;
  pinnedUrl: string | null;
  currentUrl: string | null;
}): boolean => {
  if (state.streamResume === null || state.loadingFile) return false;

  if (state.pinnedUrl !== null && state.currentUrl === state.pinnedUrl) return false;

  return Math.abs(state.playbackTime - state.streamResume) <= 2;
};

export const shouldHideCursor = (state: CursorHiddenState): boolean => {
  return (
    state.barsHidden &&
    !state.panelOpen &&
    !state.jumpOpen &&
    !state.diagnosticsOpen &&
    !state.playlistOpen &&
    !state.menuOpen &&
    state.dropAlert === null
  );
};

export const rootClass = ({
  hasFile,
  failed,
  cursorHidden,
}: {
  hasFile: boolean;
  failed: boolean;
  cursorHidden: boolean;
}): string => {
  return cn(
    "relative flex h-screen w-screen flex-col overflow-hidden",
    (!hasFile || failed) && "bg-black",
    cursorHidden && "player-cursor-hidden"
  );
};

/** Reloads and manual switches keep their own pause; the rest follow the saved preference. */
export const resolveLoadedPause = ({
  reload,
  transition,
  previousFile,
  loaded,
  pauseNextEpisode,
}: LoadedPauseState): boolean => {
  if (reload) return reload.paused;

  if (transition) return transition.paused;

  return previousFile === null || previousFile === loaded || pauseNextEpisode;
};

/** Apply the resolved pause explicitly so the paused branch never inherits a running file. */
export const restoreLoadedPause = async (state: LoadedPauseState): Promise<void> => {
  await setPaused(resolveLoadedPause(state));
};

export const fileStatePatch = (entry: MediaEntry | undefined, speed: number): FilePlaybackState => {
  return {
    speed,
    subDelay: entry?.subOffset ?? 0,
    audioDelay: entry?.audioOffset ?? 0,
    audioTrack: typeof entry?.audioTrack === "number" ? entry.audioTrack : undefined,
    audioTrackKey: entry?.audioTrackKey,
    subtitleTrack: entry?.subtitleTrack,
    subtitleTrackKey: entry?.subtitleTrackKey,
  };
};

export const modernMenuEnabled = (
  playerType: "default" | "modern",
  contextMenu: boolean
): boolean => {
  return playerType === "modern" || contextMenu;
};

export const hideDefaultTracks = (
  playerType: "default" | "modern",
  contextMenu: boolean
): boolean => {
  return playerType === "default" && contextMenu;
};

export const playerWindowTitle = ({
  network,
  mediaTitle,
  icyTitle,
  path,
  stream,
  parseTitlesPlayer,
  t,
}: {
  network?: boolean;
  mediaTitle?: string;
  icyTitle?: string;
  path: string;
  stream: StreamOpen | null;
  parseTitlesPlayer: boolean;
  t: (key: TranslationKey, variables?: TranslationVariables) => string;
}): string => {
  if (stream) {
    const episode = stream.episodeTitle
      ? t("player.title.episode.colon", { title: stream.episodeTitle })
      : t("player.title.episode", { n: stream.episodeNumber });

    return `${stream.mediaTitle} - ${episode}`;
  }

  if (!path) return t("player.media.title");

  const broadcastTitle = icyTitle?.trim() || mediaTitle?.trim();

  if (network && broadcastTitle) return broadcastTitle;

  return parseTitlesPlayer ? formatParsedTitle(path, t) : fileNameFromPath(path);
};
