import { useCallback, useEffect, useRef, useState } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import {
  playbackAtEnd,
  playbackAtStart,
  playbackIsLive,
  streamSession,
} from "@/store/player.store";
import type { ChapterJumpDirection } from "@/types/core/chapter";
import type { ControlsStateOptions } from "@/types/ui/player/controls";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { scheduleTask } from "@hullperse/hp_utils/shared";

const BOUNDARY_TIMEOUT = 2000;

export function useControlsState({ onMediaJump }: ControlsStateOptions) {
  const { t } = useI18n();
  const playPauseTitle = useKeybindTitle(t("player.media.key.play.pause"), "player.playPause");
  const prevSeekTitle = useKeybindTitle(t("player.media.controls.backward"), "player.seekBackward");
  const nextSeekTitle = useKeybindTitle(t("player.media.controls.forward"), "player.seekForward");
  const playlistTitle = useKeybindTitle(t("player.media.playlist.toggle"), "player.togglePlaylist");
  const autoHideTitle = useKeybindTitle(
    t("player.media.key.autohide.toggle"),
    "player.toggleAutoHide",
  );
  const atStart = useDerived(playbackAtStart);
  const live = useDerived(playbackIsLive);
  const atEnd = useDerived(playbackAtEnd);
  const streaming = useCell(streamSession);
  const [speedOpen, setSpeedOpen] = useState<boolean>(false);
  const [boundary, setBoundary] = useState<string | null>(null);
  const speedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!speedOpen) return;
    const onDown = (event: MouseEvent) => {
      const condition =
        speedRef.current &&
        event.target instanceof Node &&
        !speedRef.current.contains(event.target);

      if (condition) {
        setSpeedOpen(false);
      }
    };

    document.addEventListener("mousedown", onDown);

    return () => document.removeEventListener("mousedown", onDown);
  }, [speedOpen]);

  useEffect(() => {
    if (!boundary) return;
    const task = scheduleTask("timeout", BOUNDARY_TIMEOUT, () => setBoundary(null));

    return () => task.cancel();
  }, [boundary]);

  const showBoundaryMsg = useCallback<(message: string) => void>(
    (message: string) => {
      setBoundary(message);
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

  return {
    t,
    playPauseTitle,
    prevSeekTitle,
    nextSeekTitle,
    playlistTitle,
    autoHideTitle,
    atStart,
    live,
    atEnd,
    streaming,
    speedOpen,
    setSpeedOpen,
    boundary,
    speedRef,
    showBoundaryMsg,
    runFileJump,
  };
}
