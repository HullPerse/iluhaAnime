import { useCallback, useEffect, useMemo, useRef } from "react";

import { useOptimisticSave } from "@/hooks/optimistic.hook";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isNumber } from "@hullperse/hp_utils/is";
import { OptimisticControllerPool } from "@hullperse/hp_utils/optimistic";
import type { OptimisticMutationCache } from "@hullperse/hp_utils/optimistic";
import { ignore } from "@/lib/core/shared/promise.utils";
import { selectTrack as selectMpvTrack } from "@/lib/player/playback.utils";
import { applyTrackSelection, mergeTrackSelections } from "@/lib/player/track.selection.utils";
import { trackIdentity } from "@/lib/player/track.identity.utils";
import { setMediaTrack } from "@/store/media.store";
import {
  playbackAtoms,
  readTrackSeed,
  streamSession,
  writeTrackSelection,
} from "@/store/player.store";
import type { OptimisticMutationOptions } from "@/types/core/optimistic";
import type { PlayerTrackChange, PlayerTracksState } from "@/types/player/tracks";
import type { MpvTrack, StreamOpen } from "@/types/player/video.player";

const trackPool = new OptimisticControllerPool<PlayerTracksState, PlayerTrackChange>();

export function useTrackSelection({
  persistTrack,
  rememberStreamTrack,
}: {
  persistTrack: (track: MpvTrack, kind: "audio" | "sub") => void;
  rememberStreamTrack: (
    session: StreamOpen,
    kind: "audio" | "sub",
    language: string,
  ) => Promise<void>;
}) {
  const snapshotRef = useRef<PlayerTracksState | null>(null);
  const readState = useCallback<() => PlayerTracksState>(() => {
    const state = {
      tracks: playbackAtoms.tracks.get(),
      seed: readTrackSeed(),
      path: playbackAtoms.path.get(),
      session: streamSession.get(),
    };

    snapshotRef.current = state;

    return state;
  }, []);
  const options = useMemo<OptimisticMutationOptions<PlayerTracksState, PlayerTrackChange>>(() => {
    const cache: OptimisticMutationCache<PlayerTracksState> = {
      read: readState,
      cancel: () => {},
      write: (next) => {
        const tracks = mergeTrackSelections(playbackAtoms.tracks.get(), next.tracks);
        writeTrackSelection(tracks, next.seed);
      },
      invalidate: () => {},
    };

    return {
      queryKey: ["player-tracks"],
      wait: 0,
      isCurrent: () => {
        const base = snapshotRef.current;

        if (!base) return true;

        return playbackAtoms.path.get() === base.path && streamSession.get() === base.session;
      },
      key: (change) => change.kind,
      apply: applyTrackSelection,
      shouldSend: () => true,
      save: async (change) => {
        const base = snapshotRef.current ?? readState();
        const [, error] = await attempt(selectMpvTrack(change.kind, change.id));

        if (error) {
          reportBackgroundError("player.track.select", error);

          throw error;
        }

        const current =
          playbackAtoms.path.get() === base.path && streamSession.get() === base.session;

        if (current) {
          if (isNumber(change.id)) {
            const track = base.tracks.find(
              (entry) => entry.type === change.kind && entry.id === change.id,
            );

            if (track) persistTrack(track, change.kind);
          } else if (change.kind === "sub") {
            if (base.session) ignore(rememberStreamTrack(base.session, "sub", "no"));
            else if (base.path) setMediaTrack(base.path, "sub", "no");
          }
        }

        const next = applyTrackSelection(base, change);

        snapshotRef.current = next;

        return next;
      },
      cache,
    };
  }, [persistTrack, readState, rememberStreamTrack]);
  const { pendingKeys, change, waitForIdle } = useOptimisticSave<
    PlayerTracksState,
    PlayerTrackChange
  >(options, trackPool);

  useEffect(() => {
    if (pendingKeys.size === 0) snapshotRef.current = null;
  }, [pendingKeys]);

  return {
    selectTrack: useCallback<(kind: "audio" | "sub", id: number | "no") => Promise<void>>(
      async (kind: "audio" | "sub", id: number | "no") => {
        const tracks = playbackAtoms.tracks.get();
        const selected = isNumber(id)
          ? tracks.find((track) => track.type === kind && track.id === id)
          : undefined;

        change({
          kind,
          id,
          identity: selected ? trackIdentity(selected) || undefined : undefined,
        });
        await waitForIdle();
      },
      [change, waitForIdle],
    ),
  };
}
