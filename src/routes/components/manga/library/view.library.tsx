import type { ChangeEvent } from "react";
import { useCallback, useMemo, useState } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { BookOpen, LayoutGrid, List, SearchX } from "lucide-react";
import type { TranslationKey } from "@/types/core/i18n";
import { useI18n } from "@/hooks/i18n.hook";
import {
  getInlineCompletion,
  getSearchSuggestions,
  normalizeSearchText,
} from "@/lib/core/anilist/suggestions.utils";
import { MangaSearchField } from "@/routes/components/manga/search.field.manga";
import { MangaState } from "@/routes/components/manga/state.manga";
import MangaStatuses from "@/routes/components/manga/status/view.status";
import { deriveLibraryView } from "@/lib/manga/library.utils";
import { useMangaRefresh } from "@/hooks/manga/library.refresh.hook";
import { useMangaLibraryIndex, useRefetchLibrary } from "@/hooks/manga/index.context";
import {
  mangaDetail,
  mangaSection,
  librarySort,
  mangaLibraryFilter,
  mangaLibraryStatus,
} from "@/store/manga.store";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { LibrarySort } from "@/routes/components/manga/library/sort.library";
import { LibraryRefreshStatus } from "@/routes/components/manga/library/refresh.status.library";
import { LibraryEntries } from "@/routes/components/manga/library/entries.library";
import { LibraryStatusRow } from "@/routes/components/manga/library/status.row.library";
import type { LibraryCopy, MangaStatus } from "@/api/manga.api";
import type { MangaLibraryView } from "@/types/manga/library";
import type { SearchExtraValue, SearchSuggestion } from "@/types/search/search";

function statusLabelOf(
  status: string,
  statuses: readonly MangaStatus[],
  fallback: string,
): string {
  if (status === "") return fallback;

  return statuses.find((entry) => entry.id === status)?.label ?? status;
}

function viewToggle(nextView: "cards" | "list") {
  const labelKey: TranslationKey =
    nextView === "list" ? "manga.library.list" : "manga.library.cards";

  return {
    icon: nextView === "list" ? List : LayoutGrid,
    labelKey,
  };
}

function renderLibraryEmpty({
  ready,
  libraryItems,
  items,
  onToCatalog,
  onResetFilters,
  t,
}: {
  ready: boolean;
  libraryItems: readonly LibraryCopy[];
  items: readonly LibraryCopy[];
  onToCatalog: () => void;
  onResetFilters: () => void;
  t: ReturnType<typeof useI18n>["t"];
}) {
  if (!ready) return null;

  if (libraryItems.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title={t("manga.library.empty")}
        hint={t("manga.library.emptyHint")}
        action={<Button onClick={onToCatalog}>{t("manga.library.toCatalog")}</Button>}
        framed={false}
        className="p-4"
      />
    );
  }

  if (items.length > 0) return null;

  return (
    <EmptyState
      icon={SearchX}
      title={t("common.no.results")}
      hint={t("manga.library.filterHint")}
      action={<Button onClick={onResetFilters}>{t("manga.library.resetFilters")}</Button>}
      framed={false}
      className="p-4"
    />
  );
}

const handleSet: (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void = (event) =>
  mangaLibraryFilter.set(event.currentTarget.value);
const handleHide: (id: string) => void = (id) => {
  if (mangaLibraryStatus.get() === id) mangaLibraryStatus.set("");
};
const handleDeleted: (id: string) => void = (id) => {
  if (mangaLibraryStatus.get() === id) mangaLibraryStatus.set("");

  if (settingsAtoms.mangaLastStatus.get() === id) {
    patchSettings({ mangaLastStatus: "planned" });
  }
};

function MangaLibrary() {
  const { t } = useI18n();
  const nsfw = useCell(settingsAtoms.mangaSourceNsfw);
  const view = useCell(settingsAtoms.mangaLibraryView);
  const active = useCell(mangaLibraryStatus);
  const search = useCell(mangaLibraryFilter);
  const [creating, setCreating] = useState<boolean>(false);
  const nextView = view === "cards" ? "list" : "cards";
  const { icon: ViewIcon, labelKey } = viewToggle(nextView);
  const viewLabel = t(labelKey);
  const sort = useCell(librarySort);
  const library = useMangaLibraryIndex();
  const refetchLibrary = useRefetchLibrary();
  const statusLabel = statusLabelOf(active, library.statuses, t("manga.library.all"));
  const { refresh, refreshing, progress, cancel } = useMangaRefresh(active, statusLabel);
  const normalized = useMemo<string>(() => normalizeSearchText(search.trim()), [search]);
  const libraryView = useMemo<MangaLibraryView>(
    () => deriveLibraryView(library.items, active, normalized, sort.key, sort.dir),
    [active, library.items, normalized, sort.dir, sort.key],
  );
  const { available, matching, items } = libraryView;
  const extraValues = useMemo<SearchExtraValue[]>(
    () =>
      available.length > 0
        ? available.map(({ title }): SearchExtraValue => ({ value: title, kind: "manga" }))
        : [],
    [available],
  );
  const suggestions = useMemo<SearchSuggestion[]>(
    () =>
      normalized
        ? getSearchSuggestions(search, {
            extraValues,
            limit: 8,
          })
        : [],
    [extraValues, normalized, search],
  );

  const handleSearch = useCallback<() => void>(
    () => mangaLibraryFilter.set(search.trim()),
    [search],
  );
  const handlePatchSettings = useCallback<() => void>(
    () => patchSettings({ mangaLibraryView: nextView }),
    [nextView],
  );
  const handleSetCreating = useCallback<() => void>(() => setCreating(true), [setCreating]);
  const handleRandom = useCallback<() => void>(() => {
    const item = items[Math.floor(Math.random() * items.length)];

    if (item) mangaDetail.set({ source: item.source, id: item.mangaId, title: item.title });
  }, [items]);
  const handleClose = useCallback<() => void>(() => setCreating(false), [setCreating]);
  const handleToCatalog = useCallback<() => void>(() => mangaSection.set("catalog"), []);
  const handleResetFilters = useCallback<() => void>(() => {
    mangaLibraryFilter.set("");
    mangaLibraryStatus.set("");
  }, []);
  const handleClick = async (): Promise<void> => {
    await refetchLibrary();
  };

  return (
    <div className="grid grid-cols-1 gap-1 text-xs">
      <MangaSearchField
        value={search}
        aria-label={t("manga.library.filter")}
        placeholder={t("manga.library.filter")}
        suggestions={suggestions}
        completion={getInlineCompletion(search, suggestions)}
        onChange={handleSet}
        onSelectSuggestion={(value) => mangaLibraryFilter.set(value)}
        onAcceptCompletion={(value) => mangaLibraryFilter.set(value)}
        onSearch={handleSearch}
        trailingAction={
          <Button type="button" size="icon" hint={viewLabel} onClick={handlePatchSettings}>
            <ViewIcon className="size-4" aria-hidden />
          </Button>
        }
      />
      <LibraryStatusRow
        active={active}
        statuses={library.statuses}
        items={matching}
        onCreate={handleSetCreating}
      />
      <LibrarySort
        randomDisabled={items.length === 0}
        onRandom={handleRandom}
        onRefresh={refresh}
        refreshDisabled={available.length === 0}
        refreshing={refreshing}
      />
      {progress !== null && <LibraryRefreshStatus progress={progress} onCancel={cancel} />}
      {creating && (
        <MangaStatuses
          statuses={library.statuses}
          onClose={handleClose}
          onHide={handleHide}
          onDeleted={handleDeleted}
        />
      )}
      {library.pending && <MangaState kind="loading">{t("manga.library.loading")}</MangaState>}
      {library.error && (
        <MangaState kind="error">
          {t("manga.library.failed")}
          <Button onClick={handleClick}>{t("manga.search.retry")}</Button>
        </MangaState>
      )}
      {renderLibraryEmpty({
        ready: library.success,
        libraryItems: library.items,
        items,
        onToCatalog: handleToCatalog,
        onResetFilters: handleResetFilters,
        t,
      })}
      {items.length > 0 && (
        <LibraryEntries items={items} statuses={library.statuses} view={view} nsfw={nsfw} />
      )}
    </div>
  );
}

export default MangaLibrary;
