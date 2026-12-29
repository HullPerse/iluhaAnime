import type { playerSettingsOptions } from "@/lib/player/settings/options.utils";
import type { PlayerModeDef } from "@/types/core/modes";
import type {
  EndOfFileMode,
  HwdecMode,
  PlayerCabinetId,
  PlayerModeId,
  PlayerProfileId,
  PlayerSettings,
  SeekMode,
} from "@/types/player/video.player";

type PlayerOptions = ReturnType<typeof playerSettingsOptions>;

export interface ScreenSettingsProps {
  settings: PlayerSettings;
  handlePatchSettings: (loupeMode: PlayerSettings["loupeMode"]) => void;
  modeOptions: PlayerOptions["modeOptions"];
  handleChange: (value: PlayerModeId) => void;
  cabinetOptions: PlayerOptions["cabinetOptions"];
  handleSelectChange: (value: PlayerCabinetId) => void;
  modeDef: PlayerModeDef;
  curvatureOptions: PlayerOptions["curvatureOptions"];
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
}

export interface PlaybackSettingsProps {
  hwdec: HwdecMode;
  hwdecOptions: PlayerOptions["hwdecOptions"];
  handleHwdec: (value: HwdecMode) => void;
  seekMode: SeekMode;
  seekOptions: PlayerOptions["seekOptions"];
  handleSeekMode: (value: SeekMode) => void;
  eofMode: EndOfFileMode;
  eofOptions: PlayerOptions["eofOptions"];
  handleEofMode: (value: EndOfFileMode) => void;
  settings: PlayerSettings;
  handleCheckboxChange: (pauseNextEpisode: boolean) => void;
  streaming: boolean;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
  handleformat: (value: number) => string;
  autoHide: boolean;
  onAutoHide: (autoHide: boolean) => void;
  profile: PlayerProfileId;
  profileOptions: PlayerOptions["profileOptions"];
  handleProfile: (value: PlayerProfileId) => void;
}

export interface ChaptersSettingsProps {
  streaming: boolean;
  settings: PlayerSettings;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
  handleT: (value: number) => string;
}

export interface AudioSettingsProps {
  streaming: boolean;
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
