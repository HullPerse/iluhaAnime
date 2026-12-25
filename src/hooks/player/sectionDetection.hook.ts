import { useEffect } from "react";
import * as z from "zod/mini";

import { readPlaylistEntries } from "@/lib/player/playback.utils";
import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { setDetectedSections } from "@/store/player.store";
import type { SectionDetectionMode } from "@/types/player/videoPlayer";

const DetectedSectionsSchema = z.compile(
  z.array(
    z.object({
      kind: z.enum(["opening", "ending"]),
      start: z.number(),
      end: z.number(),
      confidence: z.number(),
    })
  )
);
let nextRequestId = 0;

function parent(path: string): string {
  return path.replace(/[/\\][^/\\]+$/, "").toLowerCase();
}

export function useSectionDetection({
  path,
  playlistIndex,
  playlistCount,
  network,
  streaming,
  mode,
}: {
  path: string;
  playlistIndex: number;
  playlistCount: number;
  network: boolean | undefined;
  streaming: boolean;
  mode: SectionDetectionMode;
}): void {
  const enabled = mode !== "off";
  useEffect(() => {
    if (
      !enabled ||
      !path ||
      playlistIndex < 0 ||
      playlistCount < 2 ||
      network === true ||
      streaming
    )
      return;
    let cancelled = false;
    let started = false;
    const requestId = `${Date.now()}-${++nextRequestId}`;
    const run = async () => {
      const entries = await readPlaylistEntries();
      const current = entries[playlistIndex];

      if (!current || current.filename.toLowerCase() !== path.toLowerCase()) return;

      const neighbor = [entries[playlistIndex + 1], entries[playlistIndex - 1]].find(
        (entry) => entry && parent(entry.filename) === parent(path) && entry.filename !== path
      );

      if (!neighbor || cancelled) return;

      started = true;

      const sections = await invokeValidated("detect_episode_sections", DetectedSectionsSchema, {
        path,
        neighbor: neighbor.filename,
        requestId,
      });

      if (!cancelled) setDetectedSections(path, sections);
    };

    ignore(
      run().catch(() => {
        if (!cancelled) setDetectedSections(path, []);
      })
    );

    return () => {
      cancelled = true;

      if (started) ignore(invokeTyped("cancel_episode_sections", { requestId }));
    };
  }, [path, playlistIndex, playlistCount, network, streaming, enabled]);
}
