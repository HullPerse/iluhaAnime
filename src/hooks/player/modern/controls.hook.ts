import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback, useState } from "react";

import { SEEK_STEP } from "@/config/settings/keybinds.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { playbackAtoms, playbackIsLive } from "@/store/player.store";
import type { ChapterJumpDirection } from "@/types/core/chapter";
import type { ModernControlsOptions } from "@/types/ui/player/modern";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { scheduleTask } from "@hullperse/hp_utils/shared";

const BOUNDARY_TIMEOUT = 2000;

export function useModernControls({
  tracks,
  duration,
  onMediaJump,
  onSeekTo,
  onFrameStep,
}: ModernControlsOptions) {
  const { t } = useI18n();
  const playPauseTitle = useKeybindTitle(t("player.media.key.play.pause"), "player.playPause");
  const prevSeekTitle = useKeybindTitle(t("player.media.controls.backward"), "player.seekBackward");
  const nextSeekTitle = useKeybindTitle(t("player.media.controls.forward"), "player.seekForward");
  const playlistTitle = useKeybindTitle(t("player.media.playlist.toggle"), "player.togglePlaylist");
  const autoHideTitle = useKeybindTitle(
    t("player.media.key.autohide.toggle"),
    "player.toggleAutoHide",
  );
  const subCycleTitle = useKeybindTitle(
    t("player.media.key.subtitle.cycle"),
    "player.cycleSubtitle",
  );
  const timePos = useCell(playbackAtoms.timePos);
  const live = useDerived(playbackIsLive);
  const canStep = !live && tracks.some((track) => track.type === "video");
  const [boundary, setBoundary] = useState<string | null>(null);

  const showBoundaryMsg = useCallback<(message: string) => void>(
    (message: string) => {
      setBoundary(message);
      scheduleTask("timeout", BOUNDARY_TIMEOUT, () => setBoundary(null));
    },
    [setBoundary],
  );

  const runFileJump = useCallback<(direction: ChapterJumpDirection, forceFile: boolean) => void>(
    (direction: ChapterJumpDirection, forceFile: boolean) => {
      const edge = onMediaJump(direction, forceFile);

      if (edge) {
        showBoundaryMsg(
          t(edge === "first" ? "player.media.boundary.first" : "player.media.boundary.last"),
        );
      }
    },
    [onMediaJump, showBoundaryMsg, t],
  );

  const seekByStep = useCallback<(direction: 1 | -1) => void>(
    (direction: 1 | -1) => {
      const target = Math.max(
        0,
        Math.min(duration || Number.MAX_SAFE_INTEGER, timePos + direction * SEEK_STEP),
      );
      onSeekTo(target);
    },
    [duration, timePos, onSeekTo],
  );

  const handleRunFileJump = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(-1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleActivate = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleSeekByStep = useCallback<() => void>(() => seekByStep(-1), [seekByStep]);
  const handleFrameStep = useCallback<() => void>(() => onFrameStep(false), [onFrameStep]);
  const handleClick = useCallback<() => void>(() => onFrameStep(true), [onFrameStep]);
  const handleButtonClick = useCallback<() => void>(() => seekByStep(1), [seekByStep]);

  return {
    t,
    playPauseTitle,
    prevSeekTitle,
    nextSeekTitle,
    playlistTitle,
    autoHideTitle,
    subCycleTitle,
    timePos,
    live,
    canStep,
    boundary,
    handleRunFileJump,
    handleActivate,
    handleSeekByStep,
    handleFrameStep,
    handleClick,
    handleButtonClick,
  };
}
