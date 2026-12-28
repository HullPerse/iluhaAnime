import { useCell } from "@hullperse/hp_utils/react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { getMangaSources, mangaSources, mangaSourcesKey } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { SOURCE_PREVIEW_SIZE } from "@/config/manga/search.config";
import { useI18n } from "@/hooks/i18n.hook";
import { catalogQuery } from "@/lib/manga/catalog.query.utils";
import { sourceShowsNsfw, sourceShowsRx } from "@/lib/manga/nsfw.utils";
import { isEmptySearchPreview } from "@/lib/manga/search.preview.utils";
import AniListListsRow from "@/routes/components/anilist/lists.anilist";
import { MangaState } from "@/routes/components/manga/state.manga";
import {
  mangaQuery,
  mangaSearchPerson,
  mangaSearchSource as sourceAtom,
  mangaSection,
} from "@/store/manga.store";
import { settingsAtoms } from "@/store/settings.store";
import { MangaSearchToolbar } from "@/routes/components/manga/search/toolbar.search";
import { SearchResults } from "@/routes/components/manga/search/results.search";
import { setSource } from "@/lib/manga/search.source.utils";

function renderSearchEmpty({
  query,
  settingsReady,
  enabledCount,
  onToSources,
  t,
}: {
  query: string;
  settingsReady: boolean;
  enabledCount: number;
  onToSources: () => void;
  t: ReturnType<typeof useI18n>["t"];
}) {
  if (query === "") {
    return (
      <EmptyState icon={Search} title={t("manga.search.empty")} framed={false} className="p-4" />
    );
  }

  if (!settingsReady || enabledCount > 0) return null;

  return (
    <EmptyState
      icon={Search}
      title={t("manga.sources.none")}
      action={<Button onClick={onToSources}>{t("manga.sources.toSources")}</Button>}
      framed={false}
      className="p-4"
    />
  );
}

function MangaSearch() {
  const { t } = useI18n();
  const toolbar = useRef<HTMLDivElement>(null);
  const query = useCell(mangaQuery);
  const person = useCell(mangaSearchPerson);
  const selectedSource = useCell(sourceAtom);
  const nsfw = useCell(settingsAtoms.mangaSourceNsfw);
  const showRx = useCell(settingsAtoms.mangaSourceShowRx);
  const settings = useQuery({ queryKey: mangaSourcesKey, queryFn: getMangaSources });
  const enabled = mangaSources.filter((item) =>
    settings.data?.some((row) => row.id === item.id && row.enabled),
  );
  const source = enabled.find((item) => item.id === selectedSource)?.id;
  const sources = source ? enabled.filter((item) => item.id === source) : enabled;
  const previewSources = query && !source ? sources : [];
  const previews = useQueries({
    queries: previewSources.map((item) =>
      catalogQuery(
        item.id,
        query,
        1,
        sourceShowsNsfw(nsfw, item.id),
        sourceShowsRx(showRx, nsfw, item.id),
        person,
        SOURCE_PREVIEW_SIZE,
      ),
    ),
  });
  const emptyIds = new Set(
    previewSources
      .filter((_, index) => isEmptySearchPreview(previews[index]))
      .map((item) => item.id),
  );
  const sourceKey = previewSources.map((item) => item.id).join(",");
  const emptyKey = previewSources
    .filter((item) => emptyIds.has(item.id))
    .map((item) => item.id)
    .join(",");
  const [promoted, setPromoted] = useState<readonly MangaSource[]>([]);
  const previousEmpty = useRef<{ query: string; ids: readonly MangaSource[] }>({
    query: "",
    ids: [],
  });

  useEffect(() => {
    if (!query || source) return;

    const currentIds = new Set((sourceKey ? sourceKey.split(",") : []) as MangaSource[]);
    const empty = new Set((emptyKey ? emptyKey.split(",") : []) as MangaSource[]);
    const previous = previousEmpty.current;

    previousEmpty.current = { query, ids: [...empty] };
    setPromoted((list) => {
      if (previous.query !== query) return [];

      const found = previous.ids.filter((id) => currentIds.has(id) && !empty.has(id));
      const foundIds = new Set(found);
      const kept = list.filter((id) => currentIds.has(id) && !empty.has(id) && !foundIds.has(id));

      return found.length === 0 && kept.length === list.length ? list : [...kept, ...found];
    });
  }, [emptyKey, previousEmpty, query, source, sourceKey]);

  const promotedIds = new Set(promoted);
  const orderedSources = source
    ? sources
    : [
        ...sources.filter((item) => !emptyIds.has(item.id) && !promotedIds.has(item.id)),
        ...promoted.flatMap((id) => sources.find((item) => item.id === id) ?? []),
        ...sources.filter((item) => emptyIds.has(item.id)),
      ];

  const handleSetSource = useCallback<(id: string) => void>(
    (id) => setSource(enabled.find((item) => item.id === id)?.id ?? null, toolbar.current),
    [enabled, toolbar],
  );
  const handleToSources = useCallback<() => void>(() => mangaSection.set("sources"), []);
  const handleClick = async (): Promise<void> => {
    await settings.refetch();
  };

  return (
    <div className="grid grid-cols-1 gap-2 text-xs">
      <div
        ref={toolbar}
        className="bg-primary sticky top-0 z-(--z-sticky) grid grid-cols-1 gap-1 pb-1"
      >
        <MangaSearchToolbar sources={enabled} nsfw={nsfw} showRx={showRx} query={query} />
        {query && person && (
          <p className="windows95-small-border bg-field text-hint px-2 py-1">
            {t(
              person.role === "author" ? "manga.search.personAuthor" : "manga.search.personArtist",
              { name: person.name },
            )}
          </p>
        )}
        {query && enabled.length > 0 && (
          <AniListListsRow
            label={t("manga.sources")}
            activeTab={source ?? ""}
            tabs={[
              { id: "", label: t("manga.search.allSources") },
              ...enabled.map(({ id, name }) => ({ id, label: name })),
            ]}
            onChange={handleSetSource}
          />
        )}
      </div>
      {renderSearchEmpty({
        query,
        settingsReady: settings.isSuccess,
        enabledCount: enabled.length,
        onToSources: handleToSources,
        t,
      })}
      {query &&
        orderedSources.map(({ id, name }) => (
          <SearchResults
            key={id}
            name={name}
            source={id}
            query={query}
            nsfw={nsfw}
            showRx={showRx}
            person={person}
            expanded={source === id}
          />
        ))}
      {query && settings.isPending && (
        <MangaState kind="loading">{t("manga.library.loading")}</MangaState>
      )}
      {settings.error && (
        <MangaState kind="error">
          {t("manga.library.failed")}
          <Button onClick={handleClick}>{t("manga.search.retry")}</Button>
        </MangaState>
      )}
    </div>
  );
}

export default MangaSearch;
