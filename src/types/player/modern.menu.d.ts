import type { Dispatch, SetStateAction } from "react";
import type { StreamVariant } from "@/types/player/stream";
import type {
  EndOfFileMode,
  MpvChapter,
  MpvTrack,
  PlayerCabinetId,
  PlayerModeId,
  PlayerSettings,
  PlayerViewMode,
  StreamOpen,
} from "@/types/player/video.player";
import type { PlayerPanel } from "@/types/player/overlay.state";

export interface PlayerModernMenuDeps {
  enabled: boolean;
  hasFile: boolean;
  paused: boolean;
  tracks: MpvTrack[];
  chapters: MpvChapter[];
  playlistOpen: boolean;
  fullscreen: boolean;
  viewMode: PlayerViewMode;
  alwaysOnTop: boolean;
  speed: number;
  eofMode: EndOfFileMode;
  playerMode: PlayerModeId;
  cabinet: PlayerCabinetId;
  streamSession: StreamOpen | null;
  streamVariants: StreamVariant[];
  streamVariantsLoading: boolean;
  streamVariantsFailed: boolean;
  streamSwitching: boolean;
  onPlayPause: () => void;
  onPrevFile: () => void;
  onNextFile: () => void;
  onSelectTrack: (kind: "audio" | "sub") => (id: number | "no") => void;
  onSeekTo: (time: number) => void;
  onSpeed: (value: number) => void;
  setEofMode: (mode: EndOfFileMode) => void;
  toggleFullscreen: () => Promise<void>;
  applyViewMode: (mode: PlayerViewMode) => void;
  applyAlwaysOnTop: (value: boolean) => void;
  setPanel: Dispatch<SetStateAction<PlayerPanel>>;
  setPlaylistOpen: Dispatch<SetStateAction<boolean>>;
  handlePatchSettings: (patch: Partial<PlayerSettings>) => void;
  switchStreamVariant: (variant: StreamVariant) => Promise<boolean>;
  switchStreamQuality: (label: string) => Promise<boolean>;
  reloadStreamVariants: () => void;
}
