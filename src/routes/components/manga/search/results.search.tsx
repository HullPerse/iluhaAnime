import { useCell } from "@hullperse/hp_utils/react";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef } from "react";

import type { MangaHit, MangaPersonSearch, MangaSource } from "@/api/manga.api";
import Pagination from "@/components/shared/pagination.component";
import { SOURCE_PREVIEW_SIZE } from "@/config/manga/search.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useMangaChapterCounts } from "@/hooks/manga/chapter.counts.hook";
import { useMangaSearchLimit } from "@/hooks/manga/search.limit.hook";
import { catalogQuery } from "@/lib/manga/catalog.query.utils";
import { sourceShowsNsfw, sourceShowsRx } from "@/lib/manga/nsfw.utils";
import { isEmptySearchPreview } from "@/lib/manga/search.preview.utils";
import { MangaResultCard } from "@/routes/components/manga/card/result.card";
import { MangaState } from "@/routes/components/manga/state.manga";
import { mangaSearchPage as pageAtom } from "@/store/manga.store";
import { SearchResultsHeader } from "@/routes/components/manga/search/results.header.search";
import { SearchResultError } from "@/routes/components/manga/search/result.error.search";

export function SearchResults({
  name,
  source,
  query,
  nsfw: nsfwBySource,
  showRx: showRxBySource,
  person,
  expanded,
}: {
  name: string;
  source: MangaSource;
  query: string;
  nsfw: Record<string, boolean>;
  showRx: Record<string, boolean>;
  person: MangaPersonSearch | null;
  expanded: boolean;
}) {
  const nsfw = sourceShowsNsfw(nsfwBySource, source);
  const showRx = sourceShowsRx(showRxBySource, nsfwBySource, source);
  const activePage = useCell(pageAtom);
  const page = expanded ? activePage : 1;
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const limit = useMangaSearchLimit(expanded);
  const results = useQuery(catalogQuery(source, query, page, nsfw, showRx, person, limit));
  const { data, error, isPending, refetch } = results;
  const hits = useMemo<MangaHit[] | undefined>(() => {
    const items = data?.items;

    if (!items) return undefined;

    return expanded ? items : items.slice(0, SOURCE_PREVIEW_SIZE);
  }, [data?.items, expanded]);
  const chaptersById = useMangaChapterCounts(source, hits);
  const emptyPreview = !expanded && isEmptySearchPreview(results);

  if (emptyPreview) {
    return (
      <section aria-label={name} className="ui-panel min-w-0">
        <SearchResultsHeader
          name={name}
          source={source}
          expanded={expanded}
          heading={heading}
          showAll={false}
          onRefresh={refetch}
          refreshing={results.isFetching}
        />
      </section>
    );
  }

  return (
    <section aria-label={name} className="ui-panel min-w-0">
      <SearchResultsHeader
        name={name}
        source={source}
        expanded={expanded}
        heading={heading}
        showAll={data?.hasNext === true || (data?.items.length ?? 0) > SOURCE_PREVIEW_SIZE}
      />
      <div className="bg-field grid gap-2 p-2" aria-busy={isPending}>
        {isPending && <MangaState kind="loading">{t("manga.search.loading")}</MangaState>}
        {error && <SearchResultError error={error} onRetry={refetch} />}
        {data && hits && (
          <>
            {hits.length > 0 && (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2">
                {hits.map((hit) => (
                  <li key={hit.id} className="min-w-0">
                    <MangaResultCard
                      source={source}
                      hit={hit}
                      chapters={hit.chapters ?? chaptersById.get(hit.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
            {expanded && (page > 1 || data.hasNext) && (
              <Pagination
                sequential
                total={0}
                from={0}
                to={0}
                page={page}
                lastPage={page + Number(data.hasNext)}
                onPageChange={(next) => {
                  pageAtom.set(next);
                  heading.current?.focus({ preventScroll: true });
                  heading.current?.scrollIntoView({ block: "start" });
                }}
                statusText={t("manga.search.page", { page })}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
