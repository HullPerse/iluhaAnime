import { useCallback, useRef } from "react";

import { SEEK_STEP } from "@/config/settings/keybinds.config";
import { resolveChapterJump, resolveMediaJump } from "@/lib/core/player/chapter.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { resolveSkipTarget } from "@/lib/core/player/skip.utils";
import { seekTo } from "@/lib/player/playback.utils";
import {
  effectivePlaybackDuration,
  playbackAtoms,
  playbackIsLive,
  playerAtoms,
  SEEK_TARGET_TOLERANCE,
  setSeekTarget,
} from "@/store/player.store";
import type { ChapterJumpDirection } from "@/types/core/chapter";
import type { MpvChapter } from "@/types/player/videoPlayer";

interface SeekDeps {
  hasPrev: boolean;
  hasNext: boolean;
  onFilePrev: () => void;
  onFileNext: () => void;
}

export function useSeekHandlers({ hasPrev, hasNext, onFilePrev, onFileNext }: SeekDeps) {
  const activeSeek = useRef<Promise<void> | null>(null);
  const seekRequest = useRef(0);
  const chapterSeek = useRef<{
    chapters: MpvChapter[];
    path: string;
    time: number;
    target: number;
  } | null>(null);
  const seek = useCallback((time: number, mode = playerAtoms.seekMode.get(), scrubbing = false) => {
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
    const pending = previous ? previous.catch(() => undefined).then(send) : Promise.resolve(send());
    activeSeek.current = pending;
    const release = () => {
      if (activeSeek.current === pending) activeSeek.current = null;
    };

    ignore(pending.finally(release));

    return pending;
  }, []);

  const chapterPosition = useCallback(() => {
    const time = playbackAtoms.timePos.get();
    const jump = chapterSeek.current;

    if (
      jump?.path === playbackAtoms.path.get() &&
      jump.chapters === playbackAtoms.chapters.get() &&
      (playbackAtoms.seekTarget.get() === jump.target ||
        (time >= jump.target - SEEK_TARGET_TOLERANCE && time < jump.time))
    ) {
      return jump.time;
    }

    chapterSeek.current = null;

    return time;
  }, []);

  const seekChapter = useCallback(
    (time: number) => {
      const duration = effectivePlaybackDuration();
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
    [seek]
  );

  const onScrub = useCallback((time: number) => ignore(seek(time, "keyframes", true)), [seek]);
  const onCommitSeek = useCallback((time: number) => ignore(seek(time, "exact")), [seek]);
  const onSeekTo = useCallback((time: number) => ignore(seek(time)), [seek]);
  const onSeekChapter = useCallback((time: number) => ignore(seekChapter(time)), [seekChapter]);

  const onSeekBy = useCallback(
    (seconds: number) => {
      const duration = effectivePlaybackDuration();
      const timePos = playbackAtoms.seekTarget.get() ?? playbackAtoms.timePos.get();
      const target = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, timePos + seconds));
      onSeekTo(target);
    },
    [onSeekTo]
  );

  const onSkipChapter = useCallback(
    (time: number, nextEpisode: boolean) => {
      if (!nextEpisode && chapterSeek.current?.time === time && chapterPosition() === time) return;
      ignore(nextEpisode ? seek(time) : seekChapter(time));
    },
    [chapterPosition, seek, seekChapter]
  );

  const onSeekPercent = useCallback(
    (percent: number) => {
      const total = effectivePlaybackDuration();

      if (total <= 0) return;
      onSeekTo(total * (percent / 10));
    },
    [onSeekTo]
  );

  const onSkipShortcut = useCallback(() => {
    const skip = resolveSkipTarget(
      playbackAtoms.chapters.get(),
      chapterPosition(),
      effectivePlaybackDuration(),
      hasNext
    );

    if (!skip) return;
    onSkipChapter(skip.target, skip.nextEpisode);

    if (skip.nextEpisode) onFileNext();
  }, [chapterPosition, hasNext, onFileNext, onSkipChapter]);

  const onChapterJump = useCallback(
    (direction: ChapterJumpDirection) => {
      const jump = resolveChapterJump({
        chapters: playbackAtoms.chapters.get(),
        timePos: playbackAtoms.seekTarget.get() ?? playbackAtoms.timePos.get(),
        chapterTimePos: chapterPosition(),
        duration: effectivePlaybackDuration(),
        hasPrev,
        hasNext,
        direction,
        step: SEEK_STEP,
      });

      if (jump.kind === "chapter") onSeekChapter(jump.time);
      else if (jump.kind === "seek") onSeekTo(jump.time);
    },
    [chapterPosition, hasPrev, hasNext, onSeekChapter, onSeekTo]
  );

  const onMediaJump = useCallback(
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

      if (jump.kind === "seek") onSeekChapter(jump.time);
      else {
        chapterSeek.current = null;

        if (direction < 0) onFilePrev();
        else onFileNext();
      }

      return undefined;
    },
    [chapterPosition, hasPrev, hasNext, onFileNext, onFilePrev, onSeekChapter]
  );

  return {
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
  };
}
