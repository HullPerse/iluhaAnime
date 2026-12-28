import { useEffect } from "react";
import * as z from "zod/mini";

import { readPlaylistEntries } from "@/lib/player/playback.utils";
import { pickNeighbor, sameAnime } from "@/lib/player/section.detection.utils";
import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { setDetectedSections } from "@/store/player.store";
import type { SectionDetectionMode } from "@/types/player/video.player";

const DetectedSecsSchema = z.compile(
  z.array(
    z.object({
      kind: z.enum(["intro", "opening", "ending"]),
      start: z.number(),
      end: z.number(),
      confidence: z.number(),
    }),
  ),
);
const REMOTE_PATH = /^[a-z][a-z0-9+.-]*:\/\//i;
let nextRequestId = 0;

export function useSectionDetection({
  path,
  playlistIndex,
  playlistCount,
  network,
  streaming,
  mode,
  selectedAudio,
}: {
  path: string;
  playlistIndex: number;
  playlistCount: number;
  network: boolean | undefined;
  streaming: boolean;
  mode: SectionDetectionMode;
  selectedAudio?: number;
}): void {
  const enabled = mode !== "off";
  useEffect(() => {
    const condition =
      !enabled || !path || playlistIndex < 0 || playlistCount < 2 || network === true || streaming;

    if (condition) {
      return;
    }
    let cancelled = false;
    let started = false;
    const requestId = `${Date.now()}-${++nextRequestId}`;
    const run = async () => {
      const entries = await readPlaylistEntries();
      const current = entries[playlistIndex];

      if (!current || current.filename.toLowerCase() !== path.toLowerCase()) return;

      const neighbor = pickNeighbor(entries, playlistIndex, path);

      if (!neighbor || cancelled) return;

      started = true;

      const sections = await invokeValidated("detect_episode_sections", DetectedSecsSchema, {
        path,
        neighbor: neighbor.filename,
        requestId,
        selectedAudio: selectedAudio ?? null,
      });

      if (cancelled) return;

      setDetectedSections(path, sections);

      const next = entries[playlistIndex + 1];

      if (!next || REMOTE_PATH.test(next.filename) || !sameAnime(path, next.filename)) return;

      ignore(
        invokeTyped("prefetch_episode_sections", {
          path: next.filename,
          neighbor: path,
          selectedAudio: selectedAudio ?? null,
        }).catch(() => undefined),
      );
    };

    ignore(
      run().catch(() => {
        if (!cancelled) setDetectedSections(path, []);
      }),
    );

    return () => {
      cancelled = true;

      if (started) ignore(invokeTyped("cancel_episode_sections", { requestId }));
    };
  }, [path, playlistIndex, playlistCount, network, streaming, enabled, selectedAudio]);
}
