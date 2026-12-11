import { attemptSync } from "@hullperse/hp_utils/attempt";
import type { PlaylistEntry } from "@/types/player/playback";

/** Recognize bitrate siblings such as Anison's /AniSonFM(320), not arbitrary stations. */
export function radioQualityChoices(entries: PlaylistEntry[]): { url: string; bitrate: number }[] {
  if (entries.length < 2) return [];
  let station: string | null = null;
  const choices: { url: string; bitrate: number }[] = [];

  for (const entry of entries) {
    const [url] = attemptSync(() => new URL(entry.filename));

    if (!url || !["http:", "https:"].includes(url.protocol)) return [];
    const match = /^(.*)\((\d{2,4})\)$/.exec(url.pathname);

    if (!match) return [];
    const key = `${url.origin}${match[1]}${url.search}`;

    if (station !== null && station !== key) return [];
    station = key;
    choices.push({ url: entry.filename, bitrate: Number(match[2]) });
  }

  return new Set(choices.map((choice) => choice.bitrate)).size === choices.length ? choices : [];
}
