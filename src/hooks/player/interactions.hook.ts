import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback, useEffect } from "react";

import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerPlayback } from "@/hooks/player/playback.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { usePlayerOffsets } from "@/hooks/player/offsets.hook";
import { usePlaylistFocus } from "@/hooks/player/playlist.focus.hook";
import { useSeekHandlers } from "@/hooks/player/seek.hook";
import { usePlayerWatchProg } from "@/hooks/player/watch.progress.hook";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { LOADING_TIMEOUT_MS } from "@/lib/core/ui/loading.utils";
import { startsOnPlayerControl } from "@/lib/player/player.drag.utils";
import { patchPlayerSettings, playbackAtoms } from "@/store/player.store";

const TRACK_RESTORE_MS = 3000;

export function usePlayerInteractions({
  state,
  env,
  playback,
}: {
  state: ReturnType<typeof usePlayerState>;
  env: ReturnType<typeof usePlayerEnvironment>;
  playback: ReturnType<typeof usePlayerPlayback>;
}) {
  const {
    fileReadyRef,
    streamTracksPending,
    settings,
    fileReady,
    playlistOpen,
    playlistFocus,
    setPlaylistFocus,
  } = state;
  const { loadingFile, consumeVideoDrag, failed, hasPrev, hasNext, setLoadingFile } = env;
  const { handleRestoreTracks, onPlayPause, onFilePrev, onFileNext, onPlayIndex } = playback;

  useEffect(() => {
    if (!loadingFile) return;
    const task = scheduleTask("timeout", LOADING_TIMEOUT_MS, () => {
      if (fileReadyRef.current) setLoadingFile(false);
    });

    return () => task.cancel();
  }, [loadingFile, setLoadingFile, fileReadyRef]);

  useEffect(() => {
    if (!streamTracksPending) return;
    const task = scheduleTask("timeout", TRACK_RESTORE_MS, handleRestoreTracks);

    return () => task.cancel();
  }, [handleRestoreTracks, streamTracksPending]);

  usePlayerWatchProg({ playlistOpen });

  const handleVideoClick = useCallback<(event: ReactMouseEvent<HTMLDivElement>) => void>(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (consumeVideoDrag()) return;

      const condition2 =
        !settings.pauseOnVideoClick || event.button !== 0 || startsOnPlayerControl(event.target);

      if (condition2) {
        return;
      }

      if (!playbackAtoms.hasFile.get()) return;

      if (!fileReady || loadingFile || failed) return;
      onPlayPause();
    },
    [consumeVideoDrag, failed, fileReady, loadingFile, onPlayPause, settings.pauseOnVideoClick],
  );

  const {
    onScrub,
    onCommitSeek,
    onSeekTo,
    onSeekChapter,
    onMediaJump,
    onSeekBy,
    onSkipChapter,
    onSeekPercent,
    onSkipShortcut,
    onChapterJump,
  } = useSeekHandlers({ hasPrev, hasNext, onFilePrev, onFileNext });

  const handlePatchSettings = useCallback<(patch: Partial<typeof settings>) => void>(
    (patch: Partial<typeof settings>) => {
      patchPlayerSettings(patch);
    },
    [],
  );

  const { nudgeOffset, onResetDelays } = usePlayerOffsets();

  const { onPlaylistFocus, onPlaylistActivate } = usePlaylistFocus({
    playlistOpen,
    playlistFocus,
    setPlaylistFocus,
    onPlayIndex,
  });

  return {
    handleVideoClick,
    onScrub,
    onCommitSeek,
    onSeekTo,
    onSeekChapter,
    onMediaJump,
    onSeekBy,
    onSkipChapter,
    onSeekPercent,
    onSkipShortcut,
    onChapterJump,
    handlePatchSettings,
    nudgeOffset,
    onResetDelays,
    onPlaylistFocus,
    onPlaylistActivate,
  };
}
