import { useCallback } from "react";
import { GripVertical } from "lucide-react";
import { cn } from "cn";

import { useMediaEntry } from "@/hooks/media.hook";
import { useOnScreen } from "@/hooks/intersection.hook";
import { useCardArt } from "@/hooks/player/card.art.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { formatDragTransform } from "@/lib/ui/drag.utils";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { PlaylistEntry } from "@/types/player/playback";
import type { TFunc } from "@/types/core/i18n";

import { cardClass, cardMetaText } from "@/lib/player/playlist.utils";
import { Button } from "@/components/ui/button.component";
import { CardThumbnail } from "@/routes/components/player/media/playlist/thumbnail.playlist";
import { CurrentProgress } from "@/routes/components/player/media/playlist/progress.playlist";
import { PlaylistCardMeta } from "@/routes/components/player/media/playlist/meta.playlist";
import { PlaylistCardActions } from "@/routes/components/player/media/playlist/actions.playlist";

export function PlaylistCard({
  entry,
  position,
  current,
  focused,
  label,
  upDisabled,
  downDisabled,
  onPlay,
  onRemove,
  onMove,
  t,
}: {
  entry: PlaylistEntry;
  position: number;
  current: boolean;
  focused: boolean;
  label: string;
  upDisabled: boolean;
  downDisabled: boolean;
  onPlay: (index: number) => Promise<void>;
  onRemove: (index: number) => Promise<void>;
  onMove: (from: number, to: number) => Promise<void>;
  t: TFunc;
}) {
  const [cardRef, onScreen] = useOnScreen<HTMLDivElement>();
  const art = useCardArt(entry.filename, onScreen || current);
  const saved = useMediaEntry(entry.filename ?? null);
  const resumeRatio =
    !saved || saved.duration <= 0 || saved.position <= 0
      ? 0
      : Math.max(0, Math.min(1, saved.position / saved.duration));
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    setActivatorNodeRef,
    transform,
    isDragging,
  } = useDraggable({ id: entry.index });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: entry.index });
  const duration = art?.duration ?? 0;
  const meta = cardMetaText(art);

  const handleref = useCallback<(node: HTMLDivElement | null) => void>(
    (node) => {
      cardRef.current = node;
      setDragRef(node);
      setDropRef(node);
    },
    [cardRef, setDragRef, setDropRef],
  );
  const handleIgnore = useCallback<() => void>(() => ignore(onPlay(entry.index)), [onPlay, entry]);

  return (
    <renderParts.part1
      handleref={handleref}
      current={current}
      focused={focused}
      isOver={isOver}
      transform={transform}
      isDragging={isDragging}
      setActivatorNodeRef={setActivatorNodeRef}
      t={t}
      listeners={listeners}
      attributes={attributes}
      handleIgnore={handleIgnore}
      art={art}
      position={position}
      duration={duration}
      entry={entry}
      label={label}
      meta={meta}
      upDisabled={upDisabled}
      downDisabled={downDisabled}
      onMove={onMove}
      onRemove={onRemove}
      resumeRatio={resumeRatio}
    />
  );
}

const renderParts = { part1: renderPart1 };

function renderPart1({
  handleref,
  current,
  focused,
  isOver,
  transform,
  isDragging,
  setActivatorNodeRef,
  t,
  listeners,
  attributes,
  handleIgnore,
  art,
  position,
  duration,
  entry,
  label,
  meta,
  upDisabled,
  downDisabled,
  onMove,
  onRemove,
  resumeRatio,
}: {
  handleref: (node: HTMLDivElement | null) => void;
  current: boolean;
  focused: boolean;
  isOver: boolean;
  transform: import("../../../../../../node_modules/@dnd-kit/utilities/dist/css").Transform | null;
  isDragging: boolean;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
  t: import("@/types/core/i18n").TFunc;
  listeners:
    | import("../../../../../../node_modules/@dnd-kit/core/dist/hooks/utilities/useSyntheticListeners").SyntheticListenerMap
    | undefined;
  attributes: import("../../../../../../node_modules/@dnd-kit/core/dist/hooks/useDraggable").DraggableAttributes;
  handleIgnore: () => void;
  art: import("@/types/core/card.cache").CardArt | null;
  position: number;
  duration: number;
  entry: import("@/types/player/playback").PlaylistEntry;
  label: string;
  meta: string;
  upDisabled: boolean;
  downDisabled: boolean;
  onMove: (from: number, to: number) => Promise<void>;
  onRemove: (index: number) => Promise<void>;
  resumeRatio: number;
}) {
  return (
    <div
      ref={handleref}
      data-testid="playlist-card"
      data-current={current ? "true" : undefined}
      data-focused={focused ? "true" : undefined}
      className={cardClass({ current, focused, isOver })}
      style={{
        transform: formatDragTransform(transform),
        zIndex: isDragging ? 10 : undefined,
        opacity: isDragging ? 0.6 : undefined,
      }}
    >
      <div className="flex items-center gap-1">
        <span
          ref={setActivatorNodeRef}
          data-testid="playlist-drag-handle"
          title={t("player.media.playlist.drag")}
          aria-label={t("player.media.playlist.drag")}
          className="text-hint flex shrink-0 cursor-grab touch-none items-center self-stretch px-0.5 select-none active:cursor-grabbing"
          {...listeners}
          {...attributes}
        >
          <GripVertical className="size-4" />
        </span>
        <Button
          variant="bare"
          size="none"
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
          title={t("player.media.playlist.play")}
          aria-current={current ? "true" : undefined}
          onClick={handleIgnore}
        >
          <CardThumbnail url={art?.url} position={position} current={current} duration={duration} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span
              title={entry.filename || label}
              className={cn("windows95-font truncate text-xs", current && "font-bold")}
            >
              {label}
            </span>
            <PlaylistCardMeta meta={meta} current={current} />
          </span>
        </Button>
        <PlaylistCardActions
          entry={entry}
          upDisabled={upDisabled}
          downDisabled={downDisabled}
          onMove={onMove}
          onRemove={onRemove}
          t={t}
        />
      </div>
      {current && <CurrentProgress />}
      {!current && resumeRatio > 0 && (
        <div className="bg-field h-0.5 w-full overflow-hidden" title={label}>
          <div className="bg-hint h-full" style={{ width: `${resumeRatio * 100}%` }} />
        </div>
      )}
    </div>
  );
}
