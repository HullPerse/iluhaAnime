import type { SeekDeps } from "@/types/player/seek";
import { useCallback, useRef } from "react";

import { SEEK_STEP } from "@/config/settings/keybinds.config";
import { resolveChapterJump, resolveMediaJump } from "@/lib/core/player/chapter.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { resolveSkipTarget } from "@/lib/core/player/skip.utils";
import { seekTo } from "@/lib/player/playback.utils";
import {
  effectivePlayDur,
  playbackAtoms,
  playbackIsLive,
  playerAtoms,
  SEEK_TARGET_TOLERANCE,
  setSeekTarget,
} from "@/store/player.store";
import type { ChapterJumpDirection } from "@/types/core/chapter";
import type { MpvChapter, SeekMode } from "@/types/player/video.player";

export function useSeekHandlers({ hasPrev, hasNext, onFilePrev, onFileNext }: SeekDeps) {
  const {
    chapterSeek,
    chapterPosition,
    handleScrub,
    handleCommitSeek,
    handleSeekTo,
    handleSeekChapter,
    handleSeekBy,
    handleSkipChapter,
  } = useLogicPart1();

  const handleSeekPercent = useCallback<(percent: number) => void>(
    (percent: number) => {
      const total = effectivePlayDur();

      if (total <= 0) return;
      handleSeekTo(total * (percent / 10));
    },
    [handleSeekTo],
  );

  const handleSkipShortcut = useCallback<() => void>(() => {
    const skip = resolveSkipTarget(
      playbackAtoms.chapters.get(),
      chapterPosition(),
      effectivePlayDur(),
      hasNext,
    );

    if (!skip) return;
    handleSkipChapter(skip.target, skip.nextEpisode);

    if (skip.nextEpisode) onFileNext();
  }, [chapterPosition, hasNext, onFileNext, handleSkipChapter]);

  const handleChapterJump = useCallback<(direction: ChapterJumpDirection) => void>(
    (direction: ChapterJumpDirection) => {
      const jump = resolveChapterJump({
        chapters: playbackAtoms.chapters.get(),
        timePos: playbackAtoms.seekTarget.get() ?? playbackAtoms.timePos.get(),
        chapterTimePos: chapterPosition(),
        duration: effectivePlayDur(),
        hasPrev,
        hasNext,
        direction,
        step: SEEK_STEP,
      });

      if (jump.kind === "chapter") handleSeekChapter(jump.time);
      else if (jump.kind === "seek") handleSeekTo(jump.time);
    },
    [chapterPosition, hasPrev, hasNext, handleSeekChapter, handleSeekTo],
  );

  const handleMediaJump = useCallback<
    (direction: ChapterJumpDirection, forceFile: boolean) => "first" | "last" | undefined
  >(
    (direction: ChapterJumpDirection, forceFile: boolean) => {
      const fileOnly = forceFile || playbackIsLive.get();
      const jump = resolveMediaJump({
        chapters: fileOnly ? [] : playbackAtoms.chapters.get(),
        timePos: fileOnly ? 0 : chapterPosition(),
        hasPrev,
        hasNext,
        direction,
      });

      if (jump.kind === "boundary") return jump.edge;

      if (jump.kind === "seek") handleSeekChapter(jump.time);
      else {
        chapterSeek.current = null;

        if (direction < 0) onFilePrev();
        else onFileNext();
      }

      return undefined;
    },
    [chapterPosition, chapterSeek, hasPrev, hasNext, onFileNext, onFilePrev, handleSeekChapter],
  );

  return {
    onScrub: handleScrub,
    onCommitSeek: handleCommitSeek,
    onSeekTo: handleSeekTo,
    onSeekChapter: handleSeekChapter,
    onMediaJump: handleMediaJump,
    onSeekBy: handleSeekBy,
    onSkipChapter: handleSkipChapter,
    onSeekPercent: handleSeekPercent,
    onSkipShortcut: handleSkipShortcut,
    onChapterJump: handleChapterJump,
  };
}

function useLogicPart1() {
  const activeSeek = useRef<Promise<void> | null>(null);
  const seekRequest = useRef<number>(0);
  const chapterSeek = useRef<{
    chapters: MpvChapter[];
    path: string;
    time: number;
    target: number;
  } | null>(null);
  const seek = useCallback<(time: number, mode?: SeekMode, scrubbing?: boolean) => Promise<void>>(
    (time: number, mode = playerAtoms.seekMode.get(), scrubbing = false) => {
      if (playbackIsLive.get()) return Promise.resolve();

      if (scrubbing && activeSeek.current !== null) return Promise.resolve();
      const request = ++seekRequest.current;
      const path = playbackAtoms.path.get();
      chapterSeek.current = null;
      setSeekTarget(scrubbing ? null : time);
      const send = () => {
        if (seekRequest.current !== request || playbackAtoms.path.get() !== path) return;

        if (!scrubbing) setSeekTarget(time);

        return seekTo(time, mode, path || undefined).catch((error: unknown) => {
          if (seekRequest.current === request && playbackAtoms.path.get() === path) {
            setSeekTarget(null);
          }

          throw error;
        });
      };

      const previous = activeSeek.current;
      const pending = previous
        ? previous.catch(() => undefined).then(send)
        : Promise.resolve(send());
      activeSeek.current = pending;
      const release = () => {
        if (activeSeek.current === pending) activeSeek.current = null;
      };

      ignore(pending.finally(release));

      return pending;
    },
    [],
  );

  const chapterPosition = useCallback<() => number>(() => {
    const time = playbackAtoms.timePos.get();
    const jump = chapterSeek.current;

    const condition =
      jump?.path === playbackAtoms.path.get() &&
      jump.chapters === playbackAtoms.chapters.get() &&
      (playbackAtoms.seekTarget.get() === jump.target ||
        (time >= jump.target - SEEK_TARGET_TOLERANCE && time < jump.time));

    if (condition) {
      return jump.time;
    }

    chapterSeek.current = null;

    return time;
  }, []);

  const seekChapter = useCallback<(time: number) => Promise<void>>(
    (time: number) => {
      const duration = effectivePlayDur();
      const offset = playerAtoms.settings.get().chapterOffset;
      const target = Math.max(0, Math.min(time + offset, duration || Number.POSITIVE_INFINITY));
      const request = seek(target);
      chapterSeek.current = {
        chapters: playbackAtoms.chapters.get(),
        path: playbackAtoms.path.get(),
        time,
        target,
      };

      return request;
    },
    [seek],
  );

  const handleScrub = useCallback<(time: number) => void>(
    (time: number) => ignore(seek(time, "keyframes", true)),
    [seek],
  );
  const handleCommitSeek = useCallback<(time: number) => void>(
    (time: number) => ignore(seek(time, "exact")),
    [seek],
  );
  const handleSeekTo = useCallback<(time: number) => void>(
    (time: number) => ignore(seek(time)),
    [seek],
  );
  const handleSeekChapter = useCallback<(time: number) => void>(
    (time: number) => ignore(seekChapter(time)),
    [seekChapter],
  );

  const handleSeekBy = useCallback<(seconds: number) => void>(
    (seconds: number) => {
      const duration = effectivePlayDur();
      const timePos = playbackAtoms.seekTarget.get() ?? playbackAtoms.timePos.get();
      const target = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, timePos + seconds));
      handleSeekTo(target);
    },
    [handleSeekTo],
  );

  const handleSkipChapter = useCallback<(time: number, nextEpisode: boolean) => void>(
    (time: number, nextEpisode: boolean) => {
      if (!nextEpisode && chapterSeek.current?.time === time && chapterPosition() === time) return;
      ignore(nextEpisode ? seek(time) : seekChapter(time));
    },
    [chapterPosition, seek, seekChapter],
  );

  return {
    chapterSeek,
    chapterPosition,
    handleScrub,
    handleCommitSeek,
    handleSeekTo,
    handleSeekChapter,
    handleSeekBy,
    handleSkipChapter,
  };
}
