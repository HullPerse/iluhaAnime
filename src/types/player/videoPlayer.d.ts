import type { StreamVariant } from "@/types/player/stream";

export interface PlayerOpenRequest {
  requestId?: number;
  files: string[];
  resume?: number;
  startIndex?: number;
  watch?: PlaylistWatch | null;
  initialWatch?: WatchState | null;
  stream?: StreamOpen | null;
}

export interface StreamOpen {
  sourceId: string;
  sourceName: string;
  mediaId: string;
  mediaTitle: string;
  slug?: string;
  episodeId: string;
  episodeNumber: number;
  episodeTitle: string;
  cover?: string;
  anilistId?: number | null;
  watchKey: string;
  resume?: number;
  headers: Record<string, string>;
  proxyUrl?: string | null;
  /** Preferred audio rendition of a shared master playlist. */
  audioLanguage?: string | null;
  /** mpv `hls-bitrate` cap that pins the chosen quality rendition. */
  hlsBitrate?: number | null;
  quality: string;
  variantId: string;
  sources: StreamVariantSource[];
  variants?: StreamVariant[];
  /** External subtitle tracks offered by the selected source. */
  subtitles?: StreamSubtitleTrack[];
  mediaUrl: string;
  paused?: boolean;
}

export interface StreamVariantSource {
  url: string;
  type: string;
  quality: string;
  label: string;
  hlsBitrate?: number | null;
}

export interface AnimeLibAnime {
  id: string;
  title: string;
  synonyms: string[];
  cover?: string;
  banner?: string;
  description?: string;
  year?: number;
  status?: string;
  genres: string[];
  episodeCount?: number;
  anilistId?: number;
  subOrDub?: string;
  slugUrl: string;
}

export interface AnimeLibEpisode {
  id: string;
  number: number;
  title?: string;
  airDate?: string;
  duration?: number;
  cover?: string;
}

export interface AnimeLibVariant {
  id: string;
  name: string;
  language?: string;
  separateStream: boolean;
  player: string;
  sourceUrl: string;
}

export interface StreamSource {
  variantId: string;
  quality: string;
  label: string;
  url: string;
  type: string;
  headers: Record<string, string>;
  subtitles: StreamSubtitleTrack[];
  audioTracks: StreamAudioTrack[];
  hlsBitrate?: number | null;
}

export interface StreamSubtitleTrack {
  id: string;
  url: string;
  language: string;
  isDefault: boolean;
  headers: Record<string, string>;
}

interface StreamAudioTrack {
  id: string;
  language: string;
  title?: string | null;
  default: boolean;
}

export type PlaylistWatch =
  | { kind: "torrent"; torrentId: number; saveDir: string; anchor: string }
  | { kind: "folder"; root: string; anchor: string };

export interface PlaylistInsert {
  path: string;
  index: number;
}

export interface PlaybackSnapshot {
  mediaTitle?: string;
  icyTitle?: string;
  seekable?: boolean;
  network?: boolean;
  timePos: number;
  duration: number;
  pause: boolean;
  eofReached: boolean;
  speed: number;
  volume: number;
  muted: boolean;
  playlistIndex: number;
  playlistCount: number;
  path: string;
  fpsRender?: number;
  fpsVideo?: number;
  dropCount?: number;
  cacheDuration?: number;
  cacheBufferingState?: number;
  cacheSpeed?: number;
  cacheBytes?: number;
  cacheStart?: number;
  cacheEnd?: number;
  cacheIdle?: boolean;
  seekableRanges?: { start: number; end: number }[];
  pausedForCache?: boolean;
  seeking?: boolean;
  hwdecCurrent?: string;
  videoWidth?: number;
  videoHeight?: number;
}

type PlaybackEventKind =
  | "file-loaded"
  | "end-file"
  | "idle"
  | "shutdown"
  | "seek"
  | "playback-restart"
  | "error"
  | "video-reconfig"
  | "audio-reconfig"
  | "dropped-frames";

export interface PlaybackEvent {
  kind: PlaybackEventKind;
  path?: string;
  reason?: string;
  data?: unknown;
}

export interface DroppedFramesData {
  drops: number;
  expectedFrames: number;
  ratio: number;
  fps: number;
}

export interface MpvTrack {
  id: number;
  type: "video" | "audio" | "sub";
  title?: string;
  lang?: string;
  codec?: string;
  "demux-w"?: number;
  "demux-h"?: number;
  "demux-channels"?: string;
  "demux-samplerate"?: number;
  default?: boolean;
  forced?: boolean;
  external?: boolean;
  selected?: boolean;
  "external-filename"?: string;
}

export interface TrackSeed {
  audioTrack?: number;
  audioTrackKey?: string;
  subtitleTrack?: number | "no";
  subtitleTrackKey?: string;
}

export interface MpvChapter {
  title: string;
  time: number;
  end?: number;
}

export type SectionDetectionMode = "off" | "missing" | "prefer";

export type SectionFilterMode = "off" | "percent" | "on";

export interface DetectedSection {
  kind: "intro" | "opening" | "ending";
  start: number;
  end: number;
  confidence: number;
}

export interface WatchState {
  position: number;
  duration: number;
  audioDelay?: number;
  subDelay?: number;
  updatedAt: number;
}

export interface MediaEntry {
  path: string;
  position: number;
  duration: number;
  subOffset: number;
  audioOffset: number;
  audioTrack?: number;
  audioTrackKey?: string;
  subtitleTrack?: number | "no";
  subtitleTrackKey?: string;
  lastPlayed: number;
}

export type EndOfFileMode = "none" | "pause" | "next" | "repeat";

export type HwdecMode = "auto-safe" | "d3d11va" | "cuda" | "no";

export type PlayerProfileId = "basic" | "speed" | "quality";

export interface PlayerProfile {
  id: PlayerProfileId;
  labelKey: string;
  options: Record<string, string | number | boolean>;
}

export type SeekMode = "keyframes" | "exact";

export type PlayerViewMode = "minimal" | "compact" | "normal";

export type PlayerModeId = "normal" | "tv" | "monitor" | "mono" | "vhs";

export type PlayerCabinetId = "none" | "win95" | "wood";

export type PlayerBezelVariant = Exclude<PlayerCabinetId, "none">;

export type CrtCurvature = 0.02 | 0.04 | 0.07;

export interface PlayerSettings {
  chapterOffset: number;
  sectionDetection: SectionDetectionMode;
  sectionFilter: SectionFilterMode;
  audioDevice: string;
  audioLanguage: string;
  subtitleLanguage: string;
  pauseNextEpisode: boolean;
  fadeSeconds: number;
  prefetchNextStream: boolean;
  pauseOnVideoClick: boolean;
  loupeMode: "native" | "shader" | "off";
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  playerMode: PlayerModeId;
  cabinet: PlayerCabinetId;
  crtCurvature: CrtCurvature;
  subFontSize: number;
  subFontFamily: string;
  subColor: string;
  subBgOpacity: number;
  subBgColor: string;
  toneMap: "auto" | "manual";
  targetPeak: number;
  hdrComputePeak: boolean;
  targetPrim: "auto" | "bt.709" | "bt.2020" | "dci-p3" | "display-p3";
  targetTrc: "auto" | "bt.1886" | "srgb" | "linear" | "gamma2.2" | "pq" | "hlg";
  deband: boolean;
  loudnorm: boolean;
}

type PlayerPanel = "none" | "settings" | "tracks" | "subtitles" | "cheatsheet" | "jump";

export interface VideoMarginRatio {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
}

export interface PlayerStore {
  volume: number;
  folderPaths: string[];
  eofMode: EndOfFileMode;
  hwdec: HwdecMode;
  seekMode: SeekMode;
  autoHide: boolean;
  alwaysOnTop: boolean;
  profile: PlayerProfileId;
  settings: PlayerSettings;
  setVolume: (volume: number) => void;
  setFolderPaths: (paths: string[]) => void;
  setEofMode: (mode: EndOfFileMode) => void;
  setHwdec: (mode: HwdecMode) => void;
  setSeekMode: (mode: SeekMode) => void;
  setAutoHide: (autoHide: boolean) => void;
  setAlwaysOnTop: (alwaysOnTop: boolean) => void;
  setProfile: (profile: PlayerProfileId) => void;
  patchSettings: (patch: Partial<PlayerSettings>) => void;
}

export interface PlaybackStore {
  mediaTitle?: string;
  icyTitle?: string;
  seekable?: boolean;
  network?: boolean;
  ready: boolean;
  hasFile: boolean;
  timePos: number;
  duration: number;
  durationHint: number;
  paused: boolean;
  eofReached: boolean;
  speed: number;
  muted: boolean;
  playlistIndex: number;
  playlistCount: number;
  path: string;
  tracks: MpvTrack[];
  chapters: MpvChapter[];
  seekTarget: number | null;
  streamResume: number | null;
  seekSettle: boolean;
  fpsRender?: number;
  fpsVideo?: number;
  dropCount?: number;
  cacheDuration?: number;
  cacheBufferingState?: number;
  cacheSpeed?: number;
  cacheBytes?: number;
  cacheStart?: number;
  cacheEnd?: number;
  cacheIdle?: boolean;
  seekableRanges?: { start: number; end: number }[];
  pausedForCache?: boolean;
  hwdecCurrent?: string;
  videoWidth?: number;
  videoHeight?: number;
  setSnapshot: (snapshot: PlaybackSnapshot) => void;
  setTracks: (tracks: MpvTrack[]) => void;
  setChapters: (chapters: MpvChapter[]) => void;
  setSeekTarget: (time: number | null) => void;
  settleSeek: (path: string) => void;
  setPaused: (paused: boolean) => void;
  setMuted: (muted: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  markTrackSelected: (kind: "audio" | "sub", id: number | "no", identity?: string) => void;
  seedTrackSelection: (seed: TrackSeed) => void;
  reset: () => void;
}
