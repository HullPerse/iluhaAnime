import { DndContext, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ListVideo, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { appendFilesQuiet, readPlaylistEntries } from "@/lib/player/playback.utils";
import type { PlaylistEntry } from "@/types/player/playback";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt, attemptSequence, withFallback } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { playbackAtoms, subscribePlayback } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";
import type { PlaylistBodyProps } from "@/types/player/player";

import {
  PLAYLIST_FILE_EXTENSIONS,
  PLAYLIST_VIRTUALIZE_AFTER,
} from "@/config/player/playlist.config";
import { resolvePlaylistDrag, entryLabel, playlistCardKey } from "@/lib/player/playlist.utils";
import { PlaylistCard } from "@/routes/components/player/media/playlist/card.playlist";

function PlaylistBody({ onPlay, onRemove, onMove, focusedIndex }: PlaylistBodyProps) {
  const { t } = useI18n();

  const path = useCell(playbackAtoms.path);
  const parseTitles = useCell(settingsAtoms.parseTitlesPlayer);
  const videoExtensions = useCell(settingsAtoms.videoExtensions);
  const [entries, setEntries] = useState<PlaylistEntry[]>([]);
  const [adding, setAdding] = useState<boolean>(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const entriesRef = useRef<PlaylistEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (index) => playlistCardKey(entries, index),
    estimateSize: () => 80,
    overscan: 8,
    enabled: entries.length > PLAYLIST_VIRTUALIZE_AFTER,
  });

  const applyEntries = useCallback<(next: PlaylistEntry[]) => void>((next: PlaylistEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const refresh = useCallback<() => Promise<void>>(async () => {
    applyEntries(await readPlaylistEntries());
  }, [applyEntries]);

  const labels = useMemo<Map<number, string>>(() => {
    const map = new Map<number, string>();

    for (const entry of entries) map.set(entry.index, entryLabel(entry, parseTitles, t));

    return map;
  }, [entries, parseTitles, t]);

  useEffect(() => {
    ignore(refresh());
    let previous = playbackAtoms.playlistCount.get();

    return subscribePlayback(() => {
      const current = playbackAtoms.playlistCount.get();

      if (current !== previous) {
        previous = current;
        ignore(refresh());
      }
    });
  }, [refresh]);

  const mutate = useCallback<
    (
      action: Promise<unknown>,
      optimistic?: PlaylistEntry[],
      refreshAfter?: boolean,
    ) => Promise<void>
  >(
    async (action: Promise<unknown>, optimistic?: PlaylistEntry[], refreshAfter = true) => {
      const previous = entriesRef.current;

      if (optimistic) applyEntries(optimistic);
      const [, error] = await attempt(action);

      if (error && optimistic) {
        applyEntries(previous);

        return;
      }

      if (refreshAfter) await refresh();
    },
    [applyEntries, refresh],
  );

  const handleRemove = useCallback<(index: number) => Promise<void>>(
    (index: number) => {
      const next = entriesRef.current.filter((entry) => entry.index !== index);

      return mutate(onRemove(index), next, false);
    },
    [mutate, onRemove],
  );

  const handleMove = useCallback<(from: number, to: number) => Promise<void>>(
    (from: number, to: number) => {
      const list = entriesRef.current;
      const fromPos = list.findIndex((entry) => entry.index === from);
      const toPos = list.findIndex((entry) => entry.index === to);

      if (fromPos === -1 || toPos === -1) return mutate(onMove(from, to));
      const next = [...list];
      const [moved] = next.splice(fromPos, 1);
      next.splice(toPos, 0, moved);

      return mutate(onMove(from, to), next);
    },
    [mutate, onMove],
  );

  const handleDragEnd = useCallback<(event: DragEndEvent) => void>(
    (event: DragEndEvent) => {
      const move = resolvePlaylistDrag(event.active.id, event.over?.id);

      if (!move) return;
      ignore(handleMove(move.from, move.to));
    },
    [handleMove],
  );

  const handleAdd = useCallback<() => Promise<void>>(async () => {
    setAdding(true);
    await attemptSequence(
      [
        async () => {
          const selection = await withFallback(
            openDialog({
              multiple: true,
              filters: [
                {
                  name: t("player.media.playlist.filter"),
                  extensions: [...videoExtensions, ...PLAYLIST_FILE_EXTENSIONS],
                },
              ],
            }),
            null,
          );

          if (!selection) return;
          const files = Array.isArray(selection) ? selection : [selection];

          if (files.length > 0) await mutate(appendFilesQuiet(files), undefined, false);
        },
      ],
      { onFinally: () => setAdding(false) },
    );
  }, [setAdding, t, videoExtensions, mutate]);

  const playingName = path ? fileNameFromPath(path).toLowerCase() : "";
  const matchedIndex = playingName
    ? entries.findIndex(
        (entry) =>
          entry.filename !== "" && fileNameFromPath(entry.filename).toLowerCase() === playingName,
      )
    : -1;
  const activeIndex = matchedIndex >= 0 ? entries[matchedIndex].index : (entries[0]?.index ?? -1);
  const virtualized = entries.length > PLAYLIST_VIRTUALIZE_AFTER;
  const emptyList = entries.length === 0;
  const plainList = !emptyList && !virtualized;
  const virtualList = !emptyList && virtualized;
  const focusPosition =
    focusedIndex == null ? -1 : entries.findIndex((entry) => entry.index === focusedIndex);

  useEffect(() => {
    if (focusPosition < 0) return;

    if (virtualized) {
      virtualizer.scrollToIndex(focusPosition, { align: "auto" });

      return;
    }

    const card = scrollRef.current?.querySelector<HTMLElement>('[data-focused="true"]');
    card?.scrollIntoView({ block: "nearest" });
  }, [focusPosition, virtualized, virtualizer]);

  const handleIgnore = useCallback<() => void>(() => ignore(handleAdd()), [handleAdd]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <renderParts.part1 adding={adding} t={t} handleIgnore={handleIgnore} entries={entries} />
      <renderParts.part2
        sensors={sensors}
        handleDragEnd={handleDragEnd}
        scrollRef={scrollRef}
        entries={entries}
        emptyList={emptyList}
        t={t}
        plainList={plainList}
        activeIndex={activeIndex}
        focusPosition={focusPosition}
        labels={labels}
        onPlay={onPlay}
        handleRemove={handleRemove}
        handleMove={handleMove}
        virtualList={virtualList}
        virtualizer={virtualizer}
      />
    </div>
  );
}

export default PlaylistBody;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  adding,
  t,
  handleIgnore,
  entries,
}: {
  adding: boolean;
  t: ReturnType<typeof useI18n>["t"];
  handleIgnore: () => void;
  entries: import("@/types/player/playback").PlaylistEntry[];
}) {
  return (
    <>
      <div className="flex shrink-0 items-center p-1">
        <Button
          className="w-full"
          disabled={adding}
          title={t("player.media.playlist.add")}
          aria-label={t("player.media.playlist.add")}
          onClick={handleIgnore}
        >
          <Plus className="size-3.5" />
          <span className="windows95-font text-xs">{t("player.media.playlist.add")}</span>
        </Button>
      </div>
      {entries.length > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-1 px-2 py-0.5">
          <span className="windows95-font text-hint text-xs tabular-nums">
            {t("player.media.playlist.count", { count: entries.length })}
          </span>
        </div>
      )}
    </>
  );
}

function renderPart2({
  sensors,
  handleDragEnd,
  scrollRef,
  entries,
  emptyList,
  t,
  plainList,
  activeIndex,
  focusPosition,
  labels,
  onPlay,
  handleRemove,
  handleMove,
  virtualList,
  virtualizer,
}: {
  sensors: import("../../../../../node_modules/@dnd-kit/core/dist/sensors/types").SensorDescriptor<
    import("../../../../../node_modules/@dnd-kit/core/dist/sensors/types").SensorOptions
  >[];
  handleDragEnd: (
    event: import("../../../../../node_modules/@dnd-kit/core/dist/types/events").DragEndEvent,
  ) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  entries: import("@/types/player/playback").PlaylistEntry[];
  emptyList: boolean;
  t: ReturnType<typeof useI18n>["t"];
  plainList: boolean;
  activeIndex: number;
  focusPosition: number;
  labels: Map<number, string>;
  onPlay: (index: number) => Promise<void>;
  handleRemove: (index: number) => Promise<void>;
  handleMove: (from: number, to: number) => Promise<void>;
  virtualList: boolean;
  virtualizer: import("../../../../../node_modules/@tanstack/react-virtual/dist/esm/index").ReactVirtualizer<
    HTMLDivElement,
    Element,
    import("../../../../../node_modules/@tanstack/virtual-core/dist/esm/index").Key
  >;
}) {
  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div
        ref={scrollRef}
        data-playlist-scroll
        data-no-wheel
        data-virtual-list={entries.length > PLAYLIST_VIRTUALIZE_AFTER ? "" : undefined}
        className="min-h-0 flex-1 overflow-y-auto p-1"
      >
        {emptyList && (
          <div className="flex flex-col items-center gap-1 px-1 py-4 text-center">
            <ListVideo className="text-hint size-6" aria-hidden="true" />
            <div className="windows95-font text-xs">{t("player.media.playlist.empty")}</div>
          </div>
        )}
        {plainList &&
          entries.map((entry, position) => {
            const current = entry.index === activeIndex;

            return (
              <PlaylistCard
                key={playlistCardKey(entries, position)}
                entry={entry}
                position={position}
                current={current}
                focused={position === focusPosition}
                label={labels.get(entry.index) ?? `#${entry.index + 1}`}
                upDisabled={position === 0}
                downDisabled={position === entries.length - 1}
                onPlay={onPlay}
                onRemove={handleRemove}
                onMove={handleMove}
                t={t}
              />
            );
          })}
        {virtualList && (
          <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((virtualItem) => {
              const entry = entries[virtualItem.index];

              if (!entry) return null;
              const current = entry.index === activeIndex;

              return (
                <div
                  key={virtualItem.key}
                  data-index={virtualItem.index}
                  ref={virtualizer.measureElement}
                  className="absolute top-0 left-0 w-full pb-1"
                  style={{ transform: `translateY(${virtualItem.start}px)` }}
                >
                  <PlaylistCard
                    entry={entry}
                    position={virtualItem.index}
                    current={current}
                    focused={virtualItem.index === focusPosition}
                    label={labels.get(entry.index) ?? `#${entry.index + 1}`}
                    upDisabled={virtualItem.index === 0}
                    downDisabled={virtualItem.index === entries.length - 1}
                    onPlay={onPlay}
                    onRemove={handleRemove}
                    onMove={handleMove}
                    t={t}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DndContext>
  );
}
