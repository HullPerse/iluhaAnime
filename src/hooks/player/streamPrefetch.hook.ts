import { useEffect, useRef } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";

import { resolveNextStream } from "@/lib/player/playerStream.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { playbackAtoms, playerAtoms, streamSession, subscribePlayback } from "@/store/player.store";
import { getStreamProxyUrl, subscribeSettings } from "@/store/settings.store";
import type { StreamSourceId } from "@/types/player/stream";
import type { StreamOpen } from "@/types/player/videoPlayer";

const PREFETCH_WINDOW_SECONDS = 30;

/** Resolve one upcoming stream near EOF into the same cache used by foreground Next. */
export function useStreamPrefetch(
  stream: StreamOpen | null,
  hasNext: boolean,
  loading: boolean
): void {
  const settings = useCell(playerAtoms.settings);
  const eofMode = useCell(playerAtoms.eofMode);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!stream || !hasNext || loading || !settings.prefetchNextStream || eofMode !== "next")
      return;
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

      if (!active || attempted || busyRef.current || streamSession.get() !== stream) return;
      const duration = playbackAtoms.duration.get();
      const remaining = duration - playbackAtoms.timePos.get();

      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        remaining <= 0 ||
        remaining > PREFETCH_WINDOW_SECONDS ||
        playbackAtoms.paused.get() ||
        playbackAtoms.path.get() !== stream.mediaUrl
      )
        return;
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
