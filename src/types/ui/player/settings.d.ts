import type { playerSettingsOptions } from "@/lib/player/settings/options.utils";
import type { HwdecMode, PlayerSettings, SeekMode } from "@/types/player/video.player";

type PlayerOptions = ReturnType<typeof playerSettingsOptions>;

export interface PlaybackSettingsProps {
  hwdec: HwdecMode;
  hwdecOptions: PlayerOptions["hwdecOptions"];
  handleHwdec: (value: HwdecMode) => void;
  seekMode: SeekMode;
  seekOptions: PlayerOptions["seekOptions"];
  handleSeekMode: (value: SeekMode) => void;
  settings: PlayerSettings;
  handleCheckboxChange: (pauseNextEpisode: boolean) => void;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
}

export interface ChaptersSettingsProps {
  settings: PlayerSettings;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
}

export interface AudioSettingsProps {
  settings: PlayerSettings;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
  languageOptions: PlayerOptions["languageOptions"];
}

export interface SubtitleSettingsProps extends AudioSettingsProps {
  fontOptions: PlayerOptions["fontOptions"];
}

export interface ImageSettingsProps {
  settings: PlayerSettings;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
  primOptions: PlayerOptions["primOptions"];
  trcOptions: PlayerOptions["trcOptions"];
  tonemapOptions: PlayerOptions["tonemapOptions"];
}

export interface ResetSettingsProps {
  handleClick: () => void;
}
