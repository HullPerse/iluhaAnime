import type { ChangeEvent } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { History, Search, SearchX, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { clearMangaHistory, mangaHistoryKey } from "@/api/manga.api";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import {
  useEnsureMangaHistory,
  useMangaHistory,
  useRefetchHistory,
} from "@/hooks/manga/index.context";
import { normalizeSearchText } from "@/lib/core/anilist/suggestions.utils";
import { historyDay, timeZone } from "@/lib/manga/history.utils";
import { HistoryRow } from "@/routes/components/manga/history/row.history";
import { MangaState } from "@/routes/components/manga/state.manga";
import { settingsAtoms } from "@/store/settings.store";
import type { HistoryEntry } from "@/types/manga/history";

function renderHistoryEmpty({
  ready,
  empty,
  filter,
  rows,
  t,
}: {
  ready: boolean;
  empty: boolean;
  filter: string;
  rows: readonly HistoryEntry[];
  t: ReturnType<typeof useI18n>["t"];
}) {
  if (!ready || !empty) return null;
  const filtered = filter !== "" && rows.length > 0;

  return (
    <EmptyState
      icon={filtered ? SearchX : History}
      title={t(filtered ? "common.no.results" : "manga.history.empty")}
      hint={t(filtered ? "manga.history.filterHint" : "manga.history.emptyHint")}
      framed={false}
      className="p-4"
    />
  );
}

function groupHistory(rows: readonly HistoryEntry[], filter: string): Map<string, HistoryEntry[]> {
  const groups = new Map<string, HistoryEntry[]>();

  for (const row of rows) {
    if (filter && !normalizeSearchText(row.title).includes(filter)) continue;
    const day = historyDay(row.openedAt);
    const group = groups.get(day);

    if (group) group.push(row);
    else groups.set(day, [row]);
  }

  return groups;
}

function MangaHistory() {
  const { t } = useI18n();
  const nsfw = useCell(settingsAtoms.mangaSourceNsfw);
  const client = useQueryClient();
  const [search, setSearch] = useState<string>("");
  const history = useMangaHistory();
  const ensureHistory = useEnsureMangaHistory();
  const refetchHistory = useRefetchHistory();
  const clear = useMutation({
    mutationFn: clearMangaHistory,
    onSuccess: () => client.invalidateQueries({ queryKey: mangaHistoryKey }),
  });

  useEffect(() => {
    ensureHistory();
  }, [ensureHistory]);

  const filter = useMemo<string>(() => normalizeSearchText(search.trim()), [search]);
  const groups = useMemo<Map<string, HistoryEntry[]>>(
    () => groupHistory(history.rows, filter),
    [filter, history.rows],
  );

  const now = new Date();
  const today = now.toDateString();
  now.setDate(now.getDate() - 1);
  const yesterday = now.toDateString();

  const handleSetSearch = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((event) => setSearch(event.currentTarget.value), [setSearch]);
  const handleMutate = (): void => clear.mutate();
  const handleClick = async (): Promise<void> => {
    await refetchHistory();
  };

  return (
    <div className="flex min-w-0 flex-col gap-2 text-xs">
      <div className="ui-toolbar ui-panel flex-nowrap gap-1">
        <div className="relative min-w-0 flex-1">
          <Search
            className="text-hint pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            type="search"
            value={search}
            onChange={handleSetSearch}
            aria-label={t("manga.history.search")}
            placeholder={t("manga.history.search")}
            className="h-8 w-full pl-7"
          />
        </div>
        <span className="ui-toolbar-separator" aria-hidden />
        <Button
          size="icon"
          className="size-8"
          hint={t("manga.history.clear")}
          loading={clear.isPending}
          disabled={history.rows.length === 0}
          onClick={handleMutate}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </div>
      {history.pending && <MangaState kind="loading">{t("manga.library.loading")}</MangaState>}
      {history.error && (
        <MangaState kind="error">
          {t("manga.library.failed")}
          <Button onClick={handleClick}>{t("manga.search.retry")}</Button>
        </MangaState>
      )}
      {clear.error && <MangaState kind="error">{t("manga.library.failed")}</MangaState>}
      {renderHistoryEmpty({
        ready: history.success,
        empty: groups.size === 0,
        filter,
        rows: history.rows,
        t,
      })}
      {[...groups].map(([day, rows]) => (
        <section key={day} className="ui-panel min-w-0">
          <h2 className="ui-titlebar px-2">
            {day === today
              ? t("manga.history.today")
              : day === yesterday
                ? t("manga.history.yesterday")
                : new Date(day).toLocaleDateString("ru", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    timeZone,
                  })}
          </h2>
          <ul className="divide-muted divide-y">
            {rows.map((row) => (
              <HistoryRow key={`${row.itemId}:${row.chapterKey}`} row={row} nsfw={nsfw} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default MangaHistory;
