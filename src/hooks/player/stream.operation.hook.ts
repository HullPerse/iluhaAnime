import { useCallback, useEffect, useRef } from "react";

import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { openStream } from "@/lib/player/playback.utils";
import { resumePosition } from "@/lib/player/stream.resolve.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { addNotification } from "@/store/notification.store";
import {
  beginStreamRequest,
  playbackAtoms,
  setSeekTarget,
  streamRequest,
  streamSession,
} from "@/store/player.store";
import type { StreamOpen } from "@/types/player/video.player";

export function useStreamOperation(onFailure?: () => void) {
  const mounted = useRef<boolean>(true);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  return useCallback<
    (build: (current: StreamOpen) => Promise<StreamOpen | null>) => Promise<boolean>
  >(
    async (build: (current: StreamOpen) => Promise<StreamOpen | null>) => {
      const base = streamSession.get();

      if (!base) return false;
      const request = beginStreamRequest();
      const current = () => mounted.current && streamRequest.get() === request;
      const ownsBase = () => current() && streamSession.get() === base;
      const [next, failure] = await attempt(build(base));

      if (!ownsBase()) return false;

      if (failure || !next) {
        if (failure) reportBackgroundError("player.stream.resolve", failure);
        addNotification(
          tr("stream.playFailed"),
          "error",
          failure?.message ?? tr("stream.noNextEpisode"),
        );
        onFailure?.();

        return false;
      }

      const resume =
        next.watchKey === base.watchKey ? next.resume : await resumePosition(next.watchKey);

      if (!ownsBase()) return false;
      const requested = { ...next, resume: resume ?? 0 };
      setSeekTarget(null);
      playbackAtoms.streamResume.set(requested.resume);
      const [, openFailure] = await attempt(openStream(requested));

      if (!current()) return false;
      const latest = streamSession.get();

      const condition =
        latest !== base &&
        (latest?.watchKey !== next.watchKey || latest.mediaUrl !== next.mediaUrl);

      if (condition) {
        return false;
      }

      if (openFailure) {
        playbackAtoms.streamResume.set(null);
        reportBackgroundError("player.stream.open", openFailure);
        addNotification(tr("stream.playFailed"), "error", openFailure.message);
        onFailure?.();

        return false;
      }

      streamSession.set(requested);

      return true;
    },
    [onFailure],
  );
}
