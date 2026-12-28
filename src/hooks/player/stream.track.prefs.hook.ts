import type { TrackPrefsOptions } from "@/types/player/stream.track.prefs";
import { useEffect, useRef } from "react";

import { streamApi } from "@/api/stream.api";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { findTrackByPreference } from "@/lib/torrent/tracks.utils";
import { trackIdentity } from "@/lib/player/track.identity.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { markTrackSelected } from "@/store/player.store";
import { selectTrack } from "@/lib/player/playback.utils";
import type { MpvTrack } from "@/types/player/video.player";
import type { StreamOpen } from "@/types/player/video.player";

export function useStreamTrackPrefs(
  stream: StreamOpen | null,
  tracks: MpvTrack[],
  { enabled = true, onRestored }: TrackPrefsOptions = {},
): void {
  const appliedRef = useRef<string>("");

  useEffect(() => {
    if (!stream || !enabled || tracks.length === 0) return;
    const key = `${stream.mediaId}:${stream.episodeId}:${stream.variantId}:${stream.quality}`;

    if (appliedRef.current === key) {
      onRestored?.();

      return;
    }

    let cancelled = false;
    const apply = async () => {
      const prefs = await streamApi.prefsGet(stream.sourceId, stream.mediaId);

      if (cancelled) return;

      if (!prefs) {
        appliedRef.current = key;

        return;
      }

      const selected: ["audio" | "sub", number | "no", string | undefined][] = [];

      if (prefs.audioLang && !stream.audioLanguage) {
        const audio = findTrackByPreference(tracks, "audio", prefs.audioLang);

        if (audio) {
          await selectTrack("audio", audio.id);
          selected.push(["audio", audio.id, trackIdentity(audio) || undefined]);
        }
      }

      if (cancelled) return;

      if (!prefs.subEnabled || prefs.subLang === "no") {
        await selectTrack("sub", "no");
        selected.push(["sub", "no", undefined]);
      } else {
        const sub = prefs.subLang ? findTrackByPreference(tracks, "sub", prefs.subLang) : null;

        if (sub) {
          await selectTrack("sub", sub.id);
          selected.push(["sub", sub.id, trackIdentity(sub) || undefined]);
        }
      }

      if (cancelled) return;
      appliedRef.current = key;

      for (const [kind, id, identity] of selected) markTrackSelected(kind, id, identity);
    };

    ignore(
      attempt(apply()).then(([, failure]) => {
        if (failure) reportBackgroundError("player.track.restore", failure);

        if (!cancelled) onRestored?.();

        return undefined;
      }),
    );

    return () => {
      cancelled = true;
    };
  }, [enabled, onRestored, stream, tracks]);
}
