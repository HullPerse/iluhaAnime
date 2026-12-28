import { cn } from "cn";
import { isInteger, isNumber } from "@hullperse/hp_utils/is";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { formatClock } from "@/lib/core/text/time.utils";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import type { CardArt } from "@/types/core/card.cache";
import type { PlaylistEntry } from "@/types/player/playback";
import type { TFunc } from "@/types/core/i18n";

export function resolvePlaylistDrag(
  activeId: unknown,
  overId: unknown,
): { from: number; to: number } | null {
  const from = isNumber(activeId) ? activeId : Number(activeId);
  const to = isNumber(overId) ? overId : Number(overId);

  if (!isInteger(from) || !isInteger(to)) return null;

  if (from === to) return null;

  return { from, to };
}

export function entryLabel(entry: PlaylistEntry, parseTitles: boolean, t: TFunc): string {
  if (entry.title) return entry.title;
  const name = entry.filename ? fileNameFromPath(entry.filename) : "";

  if (!name) return `#${entry.index + 1}`;

  return parseTitles && entry.filename ? formatParsedTitle(entry.filename, t) : name;
}

export function playlistCardKeys(entries: readonly PlaylistEntry[]): string[] {
  const counts = new Map<string, number>();

  return entries.map((entry) => {
    const occurrence = (counts.get(entry.filename) ?? 0) + 1;

    counts.set(entry.filename, occurrence);

    return occurrence > 1 ? `${entry.filename}#${occurrence}` : entry.filename;
  });
}

export function cardMetaText(art: CardArt | null): string {
  const duration = art?.duration ?? 0;
  const size = art?.size ?? 0;

  if (duration > 0 && size > 0) return `${formatClock(duration)} / ${formatBytes(size)}`;

  if (size > 0) return formatBytes(size);

  return "";
}

export function cardClass({
  current,
  focused,
  isOver,
}: {
  current: boolean;
  focused: boolean;
  isOver: boolean;
}): string {
  return cn(
    "windows95-border relative mb-1 flex flex-col gap-1 p-1",
    current ? "windows95-active-border bg-secondary text-primary" : "bg-field hover:bg-surface",
    focused && "outline-secondary outline-2",
    isOver && "outline-highlight outline-2",
  );
}
