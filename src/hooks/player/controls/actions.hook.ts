import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback } from "react";

import { SEEK_STEP } from "@/config/settings/keybinds.config";
import { playbackAtoms } from "@/store/player.store";
import type { ControlActionsOptions } from "@/types/ui/player/controls";

export function useControlsActions({
  t,
  setSpeedOpen,
  speedOpen,
  showBoundaryMsg,
  runFileJump,
  duration,
  onSeekTo,
  hasNext,
  onFileNext,
}: ControlActionsOptions) {
  const seekByStep = (direction: 1 | -1) => {
    const target = Math.max(
      0,
      Math.min(
        duration || Number.MAX_SAFE_INTEGER,
        playbackAtoms.timePos.get() + direction * SEEK_STEP,
      ),
    );
    onSeekTo(target);
  };

  const handleForward = () => seekByStep(1);

  const handleBackward = () => seekByStep(-1);

  const handleClick = useCallback<() => void>(() => {
    if (!hasNext) showBoundaryMsg(t("stream.noNextEpisode"));
    else onFileNext();
  }, [hasNext, showBoundaryMsg, t, onFileNext]);
  const handleRunFileJump = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(-1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleActivate = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleSetSpeedOpen = useCallback<() => void>(
    () => setSpeedOpen(!speedOpen),
    [setSpeedOpen, speedOpen],
  );

  return {
    handleForward,
    handleBackward,
    handleClick,
    handleRunFileJump,
    handleActivate,
    handleSetSpeedOpen,
  };
}
