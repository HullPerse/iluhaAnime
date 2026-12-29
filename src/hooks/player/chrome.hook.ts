import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerPlayback } from "@/hooks/player/playback.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { usePlayerLoupe } from "@/hooks/player/loupe.hook";
import { usePlayerScreen } from "@/hooks/player/screen.hook";

export function usePlayerChrome({
  state,
  env,
  playback,
}: {
  state: ReturnType<typeof usePlayerState>;
  env: ReturnType<typeof usePlayerEnvironment>;
  playback: ReturnType<typeof usePlayerPlayback>;
}) {
  const {
    eofReached,
    eofMode,
    ready,
    hasFile,
    hasShownFrame,
    panel,
    menuOpen,
    jumpOpen,
    diagnosticsOpen,
    finished,
    settings,
  } = state;
  const { videoRef } = env;
  const { controlsReady } = playback;

  const eofPaused = eofReached && (eofMode === "pause" || eofMode === "none");
  const cabinet = usePlayerScreen(ready, settings, hasFile);
  const loupeBlocked = [
    !controlsReady,
    !hasShownFrame,
    panel,
    menuOpen,
    jumpOpen,
    diagnosticsOpen,
    finished,
  ].some(Boolean);
  usePlayerLoupe(videoRef, !loupeBlocked, settings.loupeMode);

  return { eofPaused, cabinet };
}
