import type { Dispatch, SetStateAction } from "react";

import type { useI18n } from "@/hooks/i18n.hook";
import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";
import type { ChapterJumpDirection } from "@/types/core/chapter";

export interface ControlsStateOptions {
  onMediaJump: PlayerBottomBarProps["onMediaJump"];
}

export interface ControlActionsOptions {
  t: ReturnType<typeof useI18n>["t"];
  setSpeedOpen: Dispatch<SetStateAction<boolean>>;
  speedOpen: boolean;
  showBoundaryMsg: (message: string) => void;
  runFileJump: (direction: ChapterJumpDirection, forceFile: boolean) => void;
  duration: number;
  onSeekTo: (seconds: number) => void;
  hasNext: boolean;
  onFileNext: () => void;
}
