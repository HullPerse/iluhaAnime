import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback } from "react";

import { VOLUME_STEP } from "@/config/player/video.config";
import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerPlayback } from "@/hooks/player/playback.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { playerAtoms, setAutoHide } from "@/store/player.store";
import type { KeybindAction } from "@/types/ui/keybinds";

export function usePlayerInput({
  state,
  env,
  playback,
  shortcuts,
}: {
  state: ReturnType<typeof usePlayerState>;
  env: ReturnType<typeof usePlayerEnvironment>;
  playback: ReturnType<typeof usePlayerPlayback>;
  shortcuts: (action: KeybindAction) => void;
}) {
  const { setPanel, setMenuOpen, setJumpOpen, autoHide, setPlaylistOpen, showModernMenu } = state;
  const { toggleFullscreen } = env;
  const { controlsReady, onVolume, onAddExternalAudio, onAddExternalSubtitle } = playback;

  const handleAction = useCallback<(action: KeybindAction) => void>(
    (action) => {
      const condition3 =
        controlsReady ||
        [
          "toggleFullscreen",
          "toggleAlwaysOnTop",
          "viewMinimal",
          "viewCompact",
          "viewNormal",
          "exitCinemaMode",
          "toggleCheatsheet",
          "toggleDiagnostics",
          "togglePlaylist",
          "toggleAutoHide",
        ].includes(action);

      if (condition3) {
        shortcuts(action);
      }
    },
    [controlsReady, shortcuts],
  );
  const handleWheel = useCallback<(direction: number) => void>(
    (direction) => {
      if (controlsReady) onVolume(playerAtoms.volume.get() + direction * VOLUME_STEP);
    },
    [controlsReady, onVolume],
  );
  const handleSetPanel = useCallback<() => void>(() => setPanel("settings"), [setPanel]);
  const handleIgnore = useCallback<() => void>(
    () => ignore(toggleFullscreen()),
    [toggleFullscreen],
  );
  const handleContextMenu = useCallback<
    (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void
  >(
    (event) => {
      event.preventDefault();

      if (showModernMenu) setMenuOpen(true);
    },
    [showModernMenu, setMenuOpen],
  );
  const handleSetJumpOpen = useCallback<() => void>(() => setJumpOpen(false), [setJumpOpen]);
  const handleSetAutoHide = useCallback<() => void>(() => setAutoHide(!autoHide), [autoHide]);
  const handleSetPlaylistOpen = useCallback<() => void>(
    () => setPlaylistOpen((previous) => !previous),
    [setPlaylistOpen],
  );
  const handleAddAudio = useCallback<() => void>(
    () => ignore(onAddExternalAudio()),
    [onAddExternalAudio],
  );
  const handleAddSubtitle = useCallback<() => void>(
    () => ignore(onAddExternalSubtitle()),
    [onAddExternalSubtitle],
  );
  const handleClose = useCallback<() => void>(() => setPanel(null), [setPanel]);

  return {
    handleAction,
    handleWheel,
    handleSetPanel,
    handleIgnore,
    handleContextMenu,
    handleSetJumpOpen,
    handleSetAutoHide,
    handleSetPlaylistOpen,
    handleAddAudio,
    handleAddSubtitle,
    handleClose,
  };
}
