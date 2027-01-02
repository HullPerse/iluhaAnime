import type { StreamingEpisode, StreamVariant } from "@/types/player/stream";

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
  restart?: boolean;
  headers: Record<string, string>;
  proxyUrl?: string | null;
  catalogProxyUrl?: string | null;
  audioLanguage?: string | null;
  hlsBitrate?: number | null;
  quality: string;
  variantId: string;
  sources: StreamVariantSource[];
  variants?: StreamVariant[];
  subtitles?: StreamSubtitleTrack[];
  mediaUrl: string;
  paused?: boolean;
  nativeQueue?: {
    episodes: Pick<StreamingEpisode, "id" | "number" | "title">[];
    eofMode: EndOfFileMode;
    pauseNext: boolean;
    prefetch: boolean;
  };
}

export interface StreamVariantSource {
  url: string;
  type: string;
  quality: string;
  label: string;
  hlsBitrate?: number | null;
  headers?: Record<string, string>;
  providerSections?: ProviderSections;
}

export interface ProviderSections {
  opening: [number, number] | null;
  ending: [number, number] | null;
}

export interface StreamSource extends StreamVariantSource {
  variantId: string;
  headers: Record<string, string>;
  subtitles: StreamSubtitleTrack[];
  audioTracks: StreamAudioTrack[];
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

export type SectionDetectionMode = "off" | "missing" | "prefer";

export type SectionFilterMode = "off" | "percent" | "on";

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

export type PlayerSettingsTab = "playback" | "sound" | "image";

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
