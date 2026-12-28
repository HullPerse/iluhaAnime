import type { ChangeEvent } from "react";
import { useCallback, useState } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { useQuery } from "@tanstack/react-query";
import { getMangaLibrary, mangaLibraryKey } from "@/api/manga.api";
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
import { compareItems } from "@/lib/manga/library.utils";
import { useMangaRefresh } from "@/hooks/manga/library.refresh.hook";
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

function itemsInStatus<T extends { status: string }>(
  items: readonly T[] | undefined,
  status: string,
): T[] | undefined {
  if (items === undefined) return undefined;

  return status === "" ? [...items] : items.filter((item) => item.status === status);
}

function statusLabelOf(
  status: string,
  statuses: readonly { id: string; label: string }[] | undefined,
  fallback: string,
): string {
  if (status === "") return fallback;

  return statuses?.find((entry) => entry.id === status)?.label ?? status;
}

function viewToggle(nextView: "cards" | "list") {
  const labelKey: TranslationKey =
    nextView === "list" ? "manga.library.list" : "manga.library.cards";

  return {
    icon: nextView === "list" ? List : LayoutGrid,
    labelKey,
  };
}

function sortDirection(dir: "asc" | "desc"): 1 | -1 {
  return dir === "asc" ? 1 : -1;
}

function renderLibraryEmpty({
  ready,
  data,
  items,
  onToCatalog,
  onResetFilters,
  t,
}: {
  ready: boolean;
  data: Awaited<ReturnType<typeof getMangaLibrary>> | undefined;
  items: readonly unknown[] | undefined;
  onToCatalog: () => void;
  onResetFilters: () => void;
  t: ReturnType<typeof useI18n>["t"];
}) {
  if (!ready || data === undefined) return null;

  if (data.items.length === 0) {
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

  if (items === undefined || items.length > 0) return null;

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
  const library = useQuery({
    queryKey: [...mangaLibraryKey, "all"],
    queryFn: () => getMangaLibrary(true),
  });
  const statusLabel = statusLabelOf(active, library.data?.statuses, t("manga.library.all"));
  const { refresh, refreshing, progress, cancel } = useMangaRefresh(active, statusLabel);
  const available = itemsInStatus(library.data?.items, active);
  const normalized = normalizeSearchText(search.trim());
  const matching = library.data?.items.filter((item) =>
    normalizeSearchText(item.title).includes(normalized),
  );
  const compare = compareItems[sort.key];
  const direction = sortDirection(sort.dir);
  const items = itemsInStatus(matching, active)?.sort(
    (a, b) =>
      Number(Boolean(b.favourite)) - Number(Boolean(a.favourite)) || direction * compare(a, b),
  );
  const suggestions = normalized
    ? getSearchSuggestions(search, {
        extraValues: available?.map(({ title }) => ({ value: title, kind: "manga" })),
        limit: 8,
      })
    : [];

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
    const item = items?.[Math.floor(Math.random() * items.length)];

    if (item) mangaDetail.set({ source: item.source, id: item.mangaId, title: item.title });
  }, [items]);
  const handleClose = useCallback<() => void>(() => setCreating(false), [setCreating]);
  const handleToCatalog = useCallback<() => void>(() => mangaSection.set("catalog"), []);
  const handleResetFilters = useCallback<() => void>(() => {
    mangaLibraryFilter.set("");
    mangaLibraryStatus.set("");
  }, []);
  const handleClick = async (): Promise<void> => {
    await library.refetch();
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
        data={library.data}
        items={matching ?? []}
        onCreate={handleSetCreating}
      />
      <LibrarySort
        randomDisabled={!items?.length}
        onRandom={handleRandom}
        onRefresh={refresh}
        refreshDisabled={!available?.length}
        refreshing={refreshing}
      />
      {progress !== null && <LibraryRefreshStatus progress={progress} onCancel={cancel} />}
      {creating && (
        <MangaStatuses
          statuses={library.data?.statuses ?? []}
          onClose={handleClose}
          onHide={handleHide}
          onDeleted={handleDeleted}
        />
      )}
      {library.isPending && <MangaState kind="loading">{t("manga.library.loading")}</MangaState>}
      {library.error && (
        <MangaState kind="error">
          {t("manga.library.failed")}
          <Button onClick={handleClick}>{t("manga.search.retry")}</Button>
        </MangaState>
      )}
      {renderLibraryEmpty({
        ready: library.isSuccess,
        data: library.data,
        items,
        onToCatalog: handleToCatalog,
        onResetFilters: handleResetFilters,
        t,
      })}
      {items && items.length > 0 && (
        <LibraryEntries items={items} statuses={library.data?.statuses} view={view} nsfw={nsfw} />
      )}
    </div>
  );
}

export default MangaLibrary;
