import type { GridKeyAction } from "@/types/ui/results.stream";
import { useCallback, useEffect, useRef, useState } from "react";

import Pagination from "@/components/shared/pagination.component";
import { Button } from "@/components/ui/button.component";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import { useI18n } from "@/hooks/i18n.hook";
import { setStreamCoverScope } from "@/hooks/remote.image.hook";
import { useStreamHistProgMap } from "@/hooks/stream/catalog.hook";
import { getStreamOrderLabel } from "@/config/player/stream.filters.config";
import { streamSourceConfig } from "@/config/player/stream.sources.config";
import { isTextEntryTarget } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { createMatch } from "@hullperse/hp_utils/match";
import { gridColumns } from "@/lib/core/ui/grid.columns.utils";
import {
  streamFilters,
  streamPage,
  streamQuery,
  streamSource,
  streamStore,
  submitStreamSearch,
} from "@/store/stream.store";
import type { StreamSearchPage, StreamingAnime } from "@/types/player/stream";

import { StreamCard } from "@/routes/components/stream/card.stream";
import { StreamEmpty } from "@/routes/components/stream/states/empty.states";
import { StreamError } from "@/routes/components/stream/states/error.states";
import { StreamLoadingGrid } from "@/routes/components/stream/states/loading.grid.states";

const NO_ITEMS: StreamingAnime[] = [];

const getGridStep = createMatch<GridKeyAction>().exhaustive({
  "grid-left": { column: -1, row: 0 },
  "grid-right": { column: 1, row: 0 },
  "grid-up": { column: 0, row: -1 },
  "grid-down": { column: 0, row: 1 },
});

const GRID_KEYBINDS: ResolvedHotkeyDef<GridKeyAction>[] = [
  { id: "grid-left", chord: "ArrowLeft", repeat: "hold", keybindId: "tree.collapse" },
  { id: "grid-right", chord: "ArrowRight", repeat: "hold", keybindId: "tree.expand" },
  { id: "grid-up", chord: "ArrowUp", repeat: "hold", keybindId: "tree.move.up" },
  { id: "grid-down", chord: "ArrowDown", repeat: "hold", keybindId: "tree.move.down" },
  { id: "grid-up", chord: "KeyK", repeat: "hold", keybindId: "tree.move.up" },
  { id: "grid-down", chord: "KeyJ", repeat: "hold", keybindId: "tree.move.down" },
];

const handleClick: () => void = () => submitStreamSearch("");
const handleSet: (next: number) => void = (next) => streamStore.page.set(Math.max(1, next));

function StreamResults({
  data,
  isPending,
  error,
  onOpen,
  onRetry,
}: {
  data: StreamSearchPage | undefined;
  isPending: boolean;
  error: Error | null;
  onOpen: (anime: StreamingAnime) => void;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  const query = useCell(streamQuery);
  const requestPage = useCell(streamPage);
  const source = useCell(streamSource);
  const pageSize = streamSourceConfig(source).pageSize;
  const sortBy = useCell(streamFilters).sortBy;
  const scrollRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const items = data?.items ?? NO_ITEMS;
  const progressById = useStreamHistProgMap(items.map((anime) => anime.id));

  useEffect(() => {
    if (activeIndex >= items.length) setActiveIndex(0);
  }, [activeIndex, items.length]);

  useEffect(() => {
    setStreamCoverScope(items.flatMap((anime) => (anime.cover ? [anime.cover] : [])));

    return () => setStreamCoverScope(null);
  }, [items]);

  const focusTile = useCallback<(index: number) => void>(
    (index: number) => {
      const count = items.length;

      if (count === 0) return;
      const next = Math.min(Math.max(index, 0), count - 1);
      setActiveIndex(next);
      const tiles = gridRef.current?.querySelectorAll<HTMLElement>("[data-stream-card]");
      tiles?.[next]?.focus();
    },
    [items.length],
  );
  const handleFocus = useCallback<(index: number) => void>(
    (index: number) => setActiveIndex(index),
    [],
  );

  useResolvedHotkeys<GridKeyAction>(GRID_KEYBINDS, {
    ignore: (event) =>
      isTextEntryTarget(event.target) ||
      !(event.target instanceof HTMLElement) ||
      !gridRef.current?.contains(event.target),
    onAction: (action) => {
      const step = getGridStep(action);
      focusTile(activeIndex + step.column + step.row * gridColumns(gridRef.current));
    },
  });

  if (isPending) {
    return <StreamLoadingGrid />;
  }

  if (error) {
    return (
      <StreamError title={t("stream.error.results")} detail={error.message} onRetry={onRetry} />
    );
  }

  if (items.length === 0) {
    return (
      <StreamEmpty
        message={query ? t("stream.noResults.query", { query }) : t("stream.noResults")}
        action={
          query ? (
            <Button className="h-6 px-2 text-xs" onClick={handleClick}>
              {t("stream.clear")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const page = data?.page ?? requestPage;
  const lastPage = data?.lastPage ?? (items.length < pageSize ? page : page + 1);
  const total = data?.total ?? 0;
  const from = (page - 1) * pageSize + 1;
  const to = (page - 1) * pageSize + items.length;
  const orderLabel = query ? t("stream.searchResults") : t(getStreamOrderLabel(sortBy));
  const statusText = `${orderLabel} - ${t("stream.page", { page })} - ${t("stream.page.size", {
    count: pageSize,
  })}`;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-1 overflow-hidden">
      <section
        ref={scrollRef}
        data-scroll-root
        aria-label={query ? t("stream.searchResults") : t("stream.popular")}
        className="windows95-border bg-field scroll-edge-fade min-h-0 w-full flex-1 [scrollbar-gutter:stable] overflow-y-auto border p-1"
      >
        <div
          ref={gridRef}
          className="grid [grid-template-columns:repeat(auto-fill,minmax(9rem,1fr))] content-start gap-2"
        >
          {items.map((anime, index) => (
            <StreamCard
              key={anime.id}
              anime={anime}
              index={index}
              progress={progressById.get(anime.id) ?? null}
              onOpen={onOpen}
              tabIndex={index === activeIndex ? 0 : -1}
              onFocus={handleFocus}
              noCoverLabel={t("stream.noCover")}
              watchedLabel={t("stream.history.watched")}
            />
          ))}
        </div>
      </section>
      <Pagination
        total={total}
        page={page}
        lastPage={Math.max(lastPage, page)}
        from={from}
        to={to}
        statusText={statusText}
        onPageChange={handleSet}
        scrollRef={scrollRef}
      />
    </div>
  );
}

export default StreamResults;
