import type { PlayerBottomBarKind } from "@/types/core/view";
import type { MpvChapter, MpvTrack } from "@/types/player/video.player";
import type { PlayerStream } from "@/types/player/player.stream";
import type { ChapterJumpDirection } from "@/types/core/chapter";

export interface PlayerBottomBarProps {
  variant: PlayerBottomBarKind;
  playerType: "default" | "modern";
  hasFile: boolean;
  paused: boolean;
  duration: number;
  chapters: MpvChapter[];
  tracks: MpvTrack[];
  hasPrev: boolean;
  hasNext: boolean;
  immersive: boolean;
  autoHide: boolean;
  speed: number;
  volume: number;
  muted: boolean;
  playlistOpen: boolean;
  seekTarget: number | null;
  onPlay: () => void;
  onPlayIndex?: (index: number) => Promise<void>;
  onPause: () => void;
  onPlayPause: () => void;
  onSeekTo: (seconds: number) => void;
  onScrub: (time: number) => void;
  onCommitSeek: (time: number) => void;
  onMediaJump: (
    direction: ChapterJumpDirection,
    forceFile: boolean,
  ) => "first" | "last" | undefined;
  onFileNext: () => void;
  onFrameStep: (forward: boolean) => void;
  onCycleSub: () => void;
  onSpeed: (speed: number) => void;
  onVolume: (volume: number) => void;
  onMute: () => void;
  onToggleAutoHide: () => void;
  onTogglePlaylist: () => void;
  onSelectAudio: (id: number | "no") => void;
  onSelectSub: (id: number | "no") => void;
  onAddAudio: () => void;
  onAddSubtitle: () => void;
  hideTracks: boolean;
  stream: PlayerStream;
}
