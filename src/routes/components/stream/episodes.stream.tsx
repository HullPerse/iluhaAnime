import type { ChangeEvent } from "react";
import { Check, Film, Monitor, RotateCw, SearchX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ContextMenu from "@/components/shared/context.menu.component";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { EPISODE_FILTER_THRESHOLD, EPISODE_ROW_KEYBINDS } from "@/config/player/episodes.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { isTextEntryTarget } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { formatResume, isEpisodeWatched } from "@/lib/core/anilist/history.utils";
import type { PreviewAnchor, RowKeyAction } from "@/types/player/episodes.stream";
import type { StreamHistoryEntry, StreamingEpisode } from "@/types/player/stream";
import { EpisodePreview } from "@/routes/components/stream/episodes/preview.episodes";
import { StreamInlineLoading } from "@/routes/components/stream/states/inline.loading.states";
import { EpisodeRowLoader } from "@/routes/components/stream/episode.loader.stream";

function StreamEpisodes({
  episodes,
  isPending,
  error,
  selectedId,
  loadingId,
  previews,
  history,
  onPick,
  onPickNative,
  onRetry,
}: {
  episodes: StreamingEpisode[];
  isPending: boolean;
  error: Error | null;
  selectedId: string | null;
  loadingId?: string | null;
  previews?: ReadonlyMap<number, string>;
  history?: ReadonlyMap<string, StreamHistoryEntry>;
  onPick: (episode: StreamingEpisode) => void;
  onPickNative?: (episode: StreamingEpisode) => void;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<string>("");
  const [hover, setHover] = useState<PreviewAnchor | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const visible = useMemo<StreamingEpisode[]>(() => {
    const needle = filter.trim().toLowerCase();

    if (!needle) return episodes;

    return episodes.filter((episode) =>
      `${episode.number} ${episode.title ?? ""}`.toLowerCase().includes(needle),
    );
  }, [episodes, filter]);

  const activeRow = useMemo<number>(() => {
    const selectedIndex = visible.findIndex((episode) => episode.id === selectedId);

    if (selectedIndex !== -1) return selectedIndex;

    return Math.min(activeIndex, Math.max(visible.length - 1, 0));
  }, [activeIndex, selectedId, visible]);

  const focusRow = (index: number) => {
    if (visible.length === 0) return;
    const next = Math.min(Math.max(index, 0), visible.length - 1);
    setActiveIndex(next);
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-stream-episode]");
    rows?.[next]?.focus();
  };

  useResolvedHotkeys<RowKeyAction>(EPISODE_ROW_KEYBINDS, {
    ignore: (event) =>
      isTextEntryTarget(event.target) ||
      !(event.target instanceof HTMLElement) ||
      !listRef.current?.contains(event.target),
    onAction: (action) => focusRow(activeRow + (action === "row-up" ? -1 : 1)),
  });

  useEffect(() => {
    if (activeIndex >= visible.length) setActiveIndex(0);
  }, [activeIndex, visible.length]);

  const loading = isPending;
  const failed = !loading && error !== null;
  const empty = !loading && !failed && episodes.length === 0;
  const filtered = !loading && !failed && !empty && visible.length === 0;
  const ready = !loading && !failed && !empty && !filtered;

  const handleSetFilter = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((event) => setFilter(event.target.value), [setFilter]);

  return (
    <section
      ref={listRef}
      className="windows95-border flex h-100 min-h-0 min-w-0 flex-col overflow-hidden"
    >
      <renderParts.part1
        t={t}
        episodes={episodes}
        filter={filter}
        handleSetFilter={handleSetFilter}
      />

      <renderParts.part2
        loading={loading}
        failed={failed}
        error={error}
        t={t}
        onRetry={onRetry}
        empty={empty}
        filtered={filtered}
        ready={ready}
        visible={visible}
        selectedId={selectedId}
        loadingId={loadingId}
        previews={previews}
        history={history}
        activeRow={activeRow}
        setActiveIndex={setActiveIndex}
        onPick={onPick}
        onPickNative={onPickNative}
        setHover={setHover}
      />
      <renderParts.part3 hover={hover} />
    </section>
  );
}

export default StreamEpisodes;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };

function renderPart1({
  t,
  episodes,
  filter,
  handleSetFilter,
}: {
  t: ReturnType<typeof useI18n>["t"];
  episodes: import("@/types/player/stream").StreamingEpisode[];
  filter: string;
  handleSetFilter: (event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
}) {
  return (
    <header className="bg-secondary text-title-text windows95-text sticky top-0 z-(--z-panel) flex shrink-0 items-center gap-1 px-1 py-0.5 font-bold">
      <span>{t("stream.episodes")}</span>
      <span className="text-title-text/75 font-normal">
        {t("stream.episodes.count", { count: episodes.length })}
      </span>
      {episodes.length > EPISODE_FILTER_THRESHOLD && (
        <div className="ml-auto flex items-center gap-1">
          <Input
            value={filter}
            onChange={handleSetFilter}
            placeholder={t("stream.episode.search")}
            aria-label={t("stream.episode.search")}
            className="h-5 w-40 text-xs"
            spellCheck={false}
          />
        </div>
      )}
    </header>
  );
}

function renderPart2({
  loading,
  failed,
  error,
  t,
  onRetry,
  empty,
  filtered,
  ready,
  visible,
  selectedId,
  loadingId,
  previews,
  history,
  activeRow,
  setActiveIndex,
  onPick,
  onPickNative,
  setHover,
}: {
  loading: boolean;
  failed: boolean;
  error: Error | null;
  t: ReturnType<typeof useI18n>["t"];
  onRetry: () => void;
  empty: boolean;
  filtered: boolean;
  ready: boolean;
  visible: import("@/types/player/stream").StreamingEpisode[];
  selectedId: string | null;
  loadingId: string | null | undefined;
  previews: ReadonlyMap<number, string> | undefined;
  history: ReadonlyMap<string, import("@/types/player/stream").StreamHistoryEntry> | undefined;
  activeRow: number;
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>;
  onPick: (episode: StreamingEpisode) => void;
  onPickNative: ((episode: StreamingEpisode) => void) | undefined;
  setHover: React.Dispatch<
    React.SetStateAction<import("@/types/player/episodes.stream").PreviewAnchor | null>
  >;
}) {
  return (
    <div className="bg-field min-h-0 flex-1 overflow-y-auto p-0.5">
      {loading && <StreamInlineLoading />}
      {failed && error !== null && (
        <div className="text-destructive windows95-text flex items-start gap-1 p-1" role="alert">
          <div className="min-w-0 flex-1">
            <span className="block font-bold">{t("stream.episodes.failed")}</span>
            <span className="block wrap-break-word">{formatErrorDetail(error)}</span>
          </div>
          <Button size="icon" className="size-5" hint={t("stream.retry")} onClick={onRetry}>
            <RotateCw className="size-3" aria-hidden />
          </Button>
        </div>
      )}
      {empty && (
        <EmptyState icon={Film} title={t("stream.episodes.empty")} framed={false} className="p-3" />
      )}
      {filtered && (
        <EmptyState
          icon={SearchX}
          title={t("stream.episode.none")}
          framed={false}
          className="p-3"
        />
      )}
      {ready &&
        visible.map((episode, index) => {
          const selected = episode.id === selectedId;
          const rowLoading = episode.id === loadingId;
          const date = episode.airDate?.slice(0, 10) ?? "";
          const preview = previews?.get(episode.number);
          const entry = history?.get(episode.id);
          const watched = isEpisodeWatched(entry);
          const resume = entry && !watched && entry.position > 0 ? entry.position : 0;
          let rowTone = "text-text hover:bg-surface";

          if (selected) rowTone = "bg-secondary text-title-text font-bold";
          else if (watched) rowTone = "text-hint hover:bg-surface";

          const row = (
            <Button
              variant="bare"
              size="none"
              key={episode.id}
              type="button"
              tabIndex={index === activeRow ? 0 : -1}
              data-stream-episode
              aria-current={selected ? "true" : undefined}
              aria-busy={rowLoading}
              onFocus={() => setActiveIndex(index)}
              onClick={() => onPick(episode)}
              onMouseEnter={(event) => {
                if (!preview) {
                  setHover(null);

                  return;
                }

                const rect = event.currentTarget.getBoundingClientRect();
                setHover({
                  url: preview,
                  rect: {
                    top: rect.top,
                    bottom: rect.bottom,
                    left: rect.left,
                    right: rect.right,
                  },
                });
              }}
              onMouseLeave={() => setHover(null)}
              title={episode.title ?? t("stream.episodeUntitled")}
              className={`windows95-text relative flex w-full cursor-pointer items-center gap-1 px-1 py-0.5 text-left select-none ${rowTone}`}
            >
              <span className="w-7 shrink-0 text-right tabular-nums">{episode.number}</span>
              <span className="min-w-0 flex-1 truncate">
                {episode.title ?? t("stream.episodeUntitled")}
              </span>
              {watched && (
                <Check
                  className={`size-3 shrink-0 ${selected ? "text-title-text" : "text-hint"}`}
                  aria-label={t("stream.history.watched")}
                />
              )}
              {resume > 0 && (
                <span
                  className={`shrink-0 text-xs tabular-nums ${
                    selected ? "text-title-text/75" : "text-hint"
                  }`}
                >
                  {formatResume(resume)}
                </span>
              )}
              {date && (
                <span
                  className={`shrink-0 text-xs tabular-nums ${
                    selected ? "text-title-text/75" : "text-hint"
                  }`}
                >
                  {date}
                </span>
              )}
              <EpisodeRowLoader loading={rowLoading} />
            </Button>
          );

          if (!onPickNative) return row;

          return (
            <ContextMenu
              key={episode.id}
              entries={[
                {
                  kind: "item",
                  id: "native-hls-preview",
                  label: "player.folder.open.native.preview",
                  icon: Monitor,
                  disabled: Boolean(loadingId),
                  onSelect: () => onPickNative(episode),
                },
              ]}
            >
              {row}
            </ContextMenu>
          );
        })}
    </div>
  );
}

function renderPart3({
  hover,
}: {
  hover: import("@/types/player/episodes.stream").PreviewAnchor | null;
}) {
  return hover && <EpisodePreview anchor={hover} />;
}
