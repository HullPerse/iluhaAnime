import { useEffect, useRef } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";

import { resolveNextStream } from "@/lib/player/player.stream.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { playbackAtoms, playerAtoms, streamSession, subscribePlayback } from "@/store/player.store";
import { getStreamProxyUrl, subscribeSettings } from "@/store/settings.store";
import type { StreamSourceId } from "@/types/player/stream";
import type { StreamOpen } from "@/types/player/video.player";

const PREFETCH_WIN_SECS = 30;

export function useStreamPrefetch(
  stream: StreamOpen | null,
  hasNext: boolean,
  loading: boolean,
): void {
  const settings = useCell(playerAtoms.settings);
  const eofMode = useCell(playerAtoms.eofMode);
  const busyRef = useRef<boolean>(false);

  useEffect(() => {
    const condition =
      !stream || !hasNext || loading || !settings.prefetchNextStream || eofMode !== "next";

    if (condition) {
      return;
    }
    let active = true;
    let attempted = false;
    const source = stream.sourceId as StreamSourceId;
    let route = getStreamProxyUrl(source);
    const check = () => {
      const proxy = getStreamProxyUrl(source);

      if (proxy !== route) {
        route = proxy;
        attempted = false;
      }

      const condition2 = !active || attempted || busyRef.current || streamSession.get() !== stream;

      if (condition2) return;
      const duration = playbackAtoms.duration.get();
      const remaining = duration - playbackAtoms.timePos.get();

      const condition3 =
        !Number.isFinite(duration) ||
        duration <= 0 ||
        remaining <= 0 ||
        remaining > PREFETCH_WIN_SECS ||
        playbackAtoms.paused.get() ||
        playbackAtoms.path.get() !== stream.mediaUrl;

      if (condition3) {
        return;
      }
      attempted = true;
      busyRef.current = true;
      const isCurrent = () =>
        active &&
        streamSession.get() === stream &&
        playerAtoms.settings.get().prefetchNextStream &&
        playerAtoms.eofMode.get() === "next" &&
        getStreamProxyUrl(source) === proxy;
      const warm = async () => {
        await attempt(resolveNextStream(stream, true, false, isCurrent));
        busyRef.current = false;
      };

      ignore(warm());
    };

    const unwatchPlayback = subscribePlayback(check);
    const unwatchSettings = subscribeSettings(check);
    check();

    return () => {
      active = false;
      unwatchPlayback();
      unwatchSettings();
    };
  }, [stream, hasNext, loading, settings.prefetchNextStream, eofMode]);
}
