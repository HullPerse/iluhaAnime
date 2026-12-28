import { memo } from "react";

import Image from "@/components/ui/image.component";
import { useStreamCover } from "@/hooks/remote.image.hook";
import { formatResume } from "@/lib/core/anilist/history.utils";
import { enterOrSpace } from "@/lib/ui/keyboard.utils";
import type { StreamHistoryProgress, StreamingAnime } from "@/types/player/stream";

function StreamCardView({
  anime,
  index,
  onOpen,
  tabIndex = 0,
  onFocus,
  progress = null,
  noCoverLabel,
  watchedLabel,
}: {
  anime: StreamingAnime;
  index: number;
  onOpen: (anime: StreamingAnime) => void;
  tabIndex?: number;
  onFocus: (index: number) => void;
  progress?: StreamHistoryProgress | null;
  noCoverLabel: string;
  watchedLabel: string;
}) {
  const cover = useStreamCover(anime.cover);
  const watched = progress?.watched ?? 0;
  const lastPosition = progress?.lastPosition ?? 0;
  let watchLabel: string | null = null;

  if (progress) {
    if (watched > 0) watchLabel = `${watched} ${watchedLabel}`;
    else if (lastPosition > 0) watchLabel = formatResume(lastPosition);
  }

  const meta = [anime.year != null ? String(anime.year) : null, anime.mediaType ?? null].filter(
    Boolean,
  );

  return (
    <div className="windows95-active-border bg-field flex w-full flex-col overflow-hidden select-none [contain-intrinsic-size:auto] [content-visibility:auto]">
      <div
        role="button"
        tabIndex={tabIndex}
        data-stream-card
        onFocus={() => onFocus(index)}
        onClick={() => onOpen(anime)}
        onKeyDown={enterOrSpace(() => onOpen(anime))}
        aria-label={anime.title}
        title={anime.title}
        className="bg-field relative aspect-3/4 w-full shrink-0 overflow-hidden hover:cursor-pointer hover:brightness-110 focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted active:brightness-90"
      >
        {cover ? (
          <Image
            src={cover}
            alt={anime.title}
            className="bg-field h-full w-full"
            type="cover"
            loading="lazy"
          />
        ) : (
          <div className="text-hint bg-field windows95-text flex h-full w-full items-center justify-center text-center">
            {noCoverLabel}
          </div>
        )}
        {watchLabel && (
          <span
            className="bg-primary text-text windows95-small-border absolute top-1 left-1 px-1 py-0.5 text-xs leading-none font-bold"
            title={progress?.title}
          >
            {watchLabel}
          </span>
        )}
        {anime.rating != null && anime.rating > 0 && (
          <span className="bg-secondary text-title-text absolute bottom-1 left-1 px-1 py-0.5 text-xs leading-none font-bold">
            {`${anime.rating.toFixed(1)}/10`}
          </span>
        )}
        {anime.status && (
          <span className="bg-secondary text-title-text windows95-text absolute right-0 bottom-0 px-1 py-0.5 text-xs leading-none font-bold">
            {anime.status}
          </span>
        )}
      </div>

      <div className="bg-primary flex h-10 shrink-0 flex-col justify-center gap-0 px-1 py-1">
        <h3
          className="windows95-text min-w-0 truncate text-xs leading-tight font-bold"
          title={anime.title}
        >
          {anime.title}
        </h3>
        <span className="text-hint windows95-text min-w-0 truncate text-xs leading-tight">
          {meta.join(", ")}
        </span>
      </div>
    </div>
  );
}

export const StreamCard = memo(
  StreamCardView,
  (previous, next) =>
    previous.anime.id === next.anime.id &&
    previous.anime.title === next.anime.title &&
    previous.anime.cover === next.anime.cover &&
    previous.anime.year === next.anime.year &&
    previous.anime.status === next.anime.status &&
    previous.anime.mediaType === next.anime.mediaType &&
    previous.anime.rating === next.anime.rating &&
    previous.progress === next.progress &&
    previous.tabIndex === next.tabIndex &&
    previous.index === next.index &&
    previous.onOpen === next.onOpen &&
    previous.onFocus === next.onFocus &&
    previous.noCoverLabel === next.noCoverLabel &&
    previous.watchedLabel === next.watchedLabel,
);
