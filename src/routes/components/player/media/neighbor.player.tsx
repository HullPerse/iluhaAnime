import type { BaseUIEvent } from "@base-ui/react/types";
import { ListVideo, SkipBack, SkipForward } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { fetchVideoCard, getCachedCard } from "@/lib/core/player/card.cache.utils";
import type { CardArt } from "@/types/core/card.cache";
import { readPlaylistEntries } from "@/lib/player/playback.utils";
import type { PlaylistEntry } from "@/types/player/playback";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { ignore } from "@/lib/core/shared/promise.utils";
import { formatClock } from "@/lib/core/text/time.utils";
import { playbackAtoms } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";

import { HOVER_DEBOUNCE_MS, neighborAt } from "@/lib/player/neighbor.utils";

function NeighborFileButton({
  direction,
  hasTarget,
  title,
  ariaLabel,
  onActivate,
}: {
  direction: "prev" | "next";
  hasTarget: boolean;
  title: string;
  ariaLabel: string;
  onActivate: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  const { t } = useI18n();
  const currentPath = useCell(playbackAtoms.path);
  const playlistIndex = useCell(playbackAtoms.playlistIndex);
  const parseTitles = useCell(settingsAtoms.parseTitlesPlayer);
  const [open, setOpen] = useState<boolean>(false);
  const [entry, setEntry] = useState<PlaylistEntry | null>(null);
  const [art, setArt] = useState<CardArt | null>(null);
  const requestRef = useRef<number>(0);
  const hintedTitle = useKeybindTitle(
    title,
    direction === "prev" ? "player.prevChapter" : "player.nextChapter",
  );

  const handleClose = useCallback<() => void>(() => {
    requestRef.current += 1;
    setOpen(false);
    setEntry(null);
    setArt(null);
  }, [requestRef, setOpen, setEntry, setArt]);

  useEffect(() => {
    if (!open || !hasTarget || !currentPath) return;
    const request = requestRef.current + 1;
    requestRef.current = request;
    const task = scheduleTask("timeout", HOVER_DEBOUNCE_MS, () => {
      ignore(
        readPlaylistEntries().then((entries) => {
          if (requestRef.current !== request) return;
          const neighbor = neighborAt(entries, currentPath, playlistIndex, direction);

          if (!neighbor) return;
          setEntry(neighbor);

          if (!neighbor.filename) return;
          const cached = getCachedCard(neighbor.filename);

          if (cached) {
            setArt(cached);

            return;
          }

          ignore(
            fetchVideoCard(neighbor.filename).then((card) => {
              if (requestRef.current !== request || !card) return null;
              setArt(card);

              return null;
            }),
          );

          return null;
        }),
      );
    });

    return () => task.cancel();
  }, [open, hasTarget, currentPath, playlistIndex, direction]);

  const label = entry
    ? entry.title ||
      (entry.filename
        ? parseTitles
          ? formatParsedTitle(entry.filename, t)
          : fileNameFromPath(entry.filename)
        : `#${entry.index + 1}`)
    : "";

  const handleMouseEnter = useCallback<() => void>(() => {
    if (hasTarget) setOpen(true);
  }, [hasTarget, setOpen]);
  const handleClick = useCallback<
    (event: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (event) => {
      handleClose();
      onActivate(event);
    },
    [handleClose, onActivate],
  );
  const handleFocus = useCallback<() => void>(() => {
    if (hasTarget) setOpen(true);
  }, [hasTarget, setOpen]);

  return (
    <div className="relative" onMouseEnter={handleMouseEnter} onMouseLeave={handleClose}>
      <Button
        size="icon"
        className="size-6"
        title={hintedTitle}
        aria-label={ariaLabel}
        onClick={handleClick}
        onFocus={handleFocus}
        onBlur={handleClose}
      >
        {direction === "prev" ? (
          <SkipBack className="size-4" />
        ) : (
          <SkipForward className="size-4" />
        )}
      </Button>
      {open && entry && (
        <div
          aria-hidden="true"
          className="windows95-border bg-primary pointer-events-none absolute bottom-full left-1/2 z-(--z-dialog) mb-1 w-32 -translate-x-1/2 p-1"
        >
          {art?.url ? (
            <img src={art.url} alt="" className="h-16 w-full object-cover" draggable={false} />
          ) : (
            <div className="bg-field flex h-16 w-full items-center justify-center">
              <ListVideo className="text-hint size-4" />
            </div>
          )}
          <div className="windows95-font truncate text-xs" title={label}>
            {label}
          </div>
          {art && art.duration > 0 && (
            <div className="windows95-font text-hint text-xs tabular-nums">
              {formatClock(art.duration)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default NeighborFileButton;
