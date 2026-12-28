import type { GuardState, StreamRouteGuard } from "@/types/player/stream.route";

export type { StreamRouteGuard };
import { useCallback, useEffect, useRef } from "react";
import { createInterval } from "@hullperse/hp_utils/interval";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { openStream } from "@/lib/player/playback.utils";
import { refreshStream } from "@/lib/player/player.stream.utils";
import {
  alternateProxyUrl,
  streamRetryPosition,
  streamRouteKey,
} from "@/lib/player/stream.route.utils";
import { rememberStreamRoute } from "@/lib/player/stream.route.memory.utils";
import { playbackAtoms, streamSession } from "@/store/player.store";
import { getStreamProxyUrl } from "@/store/settings.store";
import type { StreamSourceId } from "@/types/player/stream";
import type { StreamOpen } from "@/types/player/video.player";

const CHECK_MS = 500;
const STALL_MS = 12_000;
const STALL_LIMIT_MS = 25_000;
const SLOW_BYTES_PER_SECOND = 32 * 1024;
const MAX_RETRIES = 2;
const RETRY_COOLDOWN_MS = 1_000;

function freshState(key: string, baseProxy: string | null): GuardState {
  return {
    key,
    attempts: 0,
    startedAt: Date.now(),
    playing: false,
    gaveUp: false,
    baseProxy,
    retriedAt: 0,
    retrying: false,
  };
}

export function useStreamRouteGuard({
  session,
  setLoadingFile,
  setFailed,
}: {
  session: StreamOpen | null;
  setLoadingFile: (loading: boolean) => void;
  setFailed: (failed: boolean) => void;
}): StreamRouteGuard {
  const stateRef = useRef<GuardState>({
    key: "",
    attempts: 0,
    startedAt: 0,
    playing: false,
    gaveUp: false,
    baseProxy: null,
    retriedAt: 0,
    retrying: false,
  });
  const sessionRef = useRef<StreamOpen | null>(session);
  const retryRef = useRef<number>(0);
  const ioRef = useRef<{ setLoadingFile: typeof setLoadingFile; setFailed: typeof setFailed }>({
    setLoadingFile,
    setFailed,
  });

  useEffect(() => {
    ioRef.current = { setLoadingFile, setFailed };
  }, [setFailed, setLoadingFile]);

  useEffect(() => {
    const key = session ? streamRouteKey(session) : "";
    sessionRef.current = session;
    const current = stateRef.current;

    if (current.key === key) return;
    retryRef.current += 1;
    stateRef.current = freshState(key, session?.proxyUrl ?? null);
  }, [session]);

  const giveUp = useCallback<() => void>(() => {
    const state = stateRef.current;

    if (state.gaveUp) return;
    state.gaveUp = true;
    state.playing = false;
    retryRef.current += 1;
    ioRef.current.setLoadingFile(false);
    ioRef.current.setFailed(true);
  }, []);

  const { retry, markPlaying } = useLogicPart1({ stateRef, sessionRef, giveUp, retryRef, ioRef });

  const failNow = useCallback<() => void>(() => {
    const current = sessionRef.current;

    if (!current) {
      ioRef.current.setLoadingFile(false);
      ioRef.current.setFailed(true);

      return;
    }

    retry();
  }, [retry]);

  const retryNow = useCallback<() => void>(() => {
    const state = stateRef.current;
    state.attempts = 0;
    state.gaveUp = false;
    state.retriedAt = 0;
    state.startedAt = Date.now();
    state.playing = false;
    retry(true);
  }, [retry]);

  return { markPlaying, failNow, retryNow };
}

function useLogicPart1({
  stateRef,
  sessionRef,
  giveUp,
  retryRef,
  ioRef,
}: {
  stateRef: React.RefObject<import("@/types/player/stream.route").GuardState>;
  sessionRef: React.RefObject<import("@/types/player/video.player").StreamOpen | null>;
  giveUp: () => void;
  retryRef: React.RefObject<number>;
  ioRef: React.RefObject<{
    setLoadingFile: (loading: boolean) => void;
    setFailed: (failed: boolean) => void;
  }>;
}) {
  const retry = useCallback<(refresh?: boolean) => void>(
    (refresh = false) => {
      const state = stateRef.current;
      const current = sessionRef.current;

      if (!current || state.gaveUp || state.retrying) return;
      const now = Date.now();

      if (now - state.retriedAt < RETRY_COOLDOWN_MS) return;

      if (state.attempts >= MAX_RETRIES) {
        giveUp();

        return;
      }

      let nextProxy: string | null | undefined;

      if (state.attempts === 0) {
        nextProxy = alternateProxyUrl(
          state.baseProxy,
          getStreamProxyUrl(current.sourceId as StreamSourceId),
        );
      }

      if (nextProxy === undefined) nextProxy = state.baseProxy;

      const resume = streamRetryPosition(current, playbackAtoms.timePos.get());
      const next: StreamOpen = {
        ...current,
        proxyUrl: nextProxy,
        resume,
        paused: playbackAtoms.paused.get(),
      };
      state.attempts += 1;
      state.retriedAt = now;
      state.startedAt = now;
      state.playing = false;
      const retryId = ++retryRef.current;
      state.retrying = true;

      if (resume !== undefined) playbackAtoms.streamResume.set(resume);
      ioRef.current.setFailed(false);
      ioRef.current.setLoadingFile(true);
      ignore(
        (async () => {
          const resolved =
            refresh || state.attempts === MAX_RETRIES ? await refreshStream(next) : next;

          if (retryRef.current !== retryId || streamSession.get() !== current) return;
          await openStream(resolved);
          const latest = streamSession.get();

          const condition =
            retryRef.current !== retryId ||
            latest?.watchKey !== current.watchKey ||
            latest.mediaUrl !== current.mediaUrl;

          if (condition) {
            return;
          }
          sessionRef.current = resolved;
          streamSession.set(resolved);
        })()
          .then(() => {
            state.retrying = false;

            return undefined;
          })
          .catch((error: unknown) => {
            state.retrying = false;
            reportBackgroundError("player.stream.route", error);

            if (retryRef.current === retryId && state.attempts >= MAX_RETRIES) giveUp();
          }),
      );
    },
    [giveUp, sessionRef, stateRef, retryRef, ioRef],
  );

  useEffect(() => {
    const { cancel } = createInterval(() => {
      const state = stateRef.current;

      if (sessionRef.current === null || state.playing || state.gaveUp) return;
      const elapsed = Date.now() - state.startedAt;

      if (elapsed < STALL_MS) return;
      const speed = playbackAtoms.cacheSpeed.get() ?? 0;
      const stalled = elapsed >= STALL_LIMIT_MS || speed < SLOW_BYTES_PER_SECOND;

      if (!stalled) return;
      retry();
    }, CHECK_MS);

    return () => {
      cancel();
      retryRef.current += 1;
    };
  }, [retry, sessionRef, retryRef, stateRef]);

  const markPlaying = useCallback<() => void>(() => {
    const state = stateRef.current;
    const current = sessionRef.current;

    if (!current) return;

    if (playbackAtoms.path.get() !== current.mediaUrl) return;
    state.playing = true;
    state.gaveUp = false;
    rememberStreamRoute(current.variantId, current.mediaUrl, current.proxyUrl);
  }, [stateRef, sessionRef]);

  return { retry, markPlaying };
}
