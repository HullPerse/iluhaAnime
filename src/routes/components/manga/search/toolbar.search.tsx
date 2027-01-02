import type { ChangeEvent } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { useQueries } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { mangaSources } from "@/api/manga.api";
import { AUTOCOMPLETE_HISTORY_LIMIT } from "@/config/search/autocomplete.config";
import { SOURCE_PREVIEW_SIZE } from "@/config/manga/search.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useMangaLibraryItems } from "@/hooks/manga/index.context";
import { useDebouncedValue } from "@/hooks/pacer.hook";
import { getInlineCompletion, getSearchSuggestions } from "@/lib/core/anilist/suggestions.utils";
import { catalogQuery } from "@/lib/manga/catalog.query.utils";
import { mangaRatingShown, sourceShowsNsfw, sourceShowsRx } from "@/lib/manga/nsfw.utils";
import { MangaSearchField } from "@/routes/components/manga/search.field.manga";
import {
  mangaSearchDraft,
  mangaSearchHistory,
  mangaSearchPerson,
  searchLocalManga,
} from "@/store/manga.store";
import { settingsAtoms } from "@/store/settings.store";
import type { SearchExtraValue, SearchSuggestion } from "@/types/search/search";

const handleSet: (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void = (event) =>
  mangaSearchDraft.set(event.currentTarget.value);

export function MangaSearchToolbar({
  sources,
  nsfw,
  showRx,
  query,
}: {
  sources: (typeof mangaSources)[number][];
  nsfw: Record<string, boolean>;
  showRx: Record<string, boolean>;
  query: string;
}) {
  const { t } = useI18n();
  const draft = useCell(mangaSearchDraft);
  const history = useCell(mangaSearchHistory);
  const person = useCell(mangaSearchPerson);
  const mode = useCell(settingsAtoms.autocompleteMode);
  const [focused, setFocused] = useState<boolean>(false);
  const value = draft.trim();
  const [debounced] = useDebouncedValue(value, { wait: 450 });
  const suggest = focused && mode !== "off" && value !== query;
  const fetchSuggestions = suggest && value.length >= 3 && value === debounced;
  const remote = useQueries({
    queries: sources.map(({ id }) => ({
      ...catalogQuery(
        id,
        debounced,
        1,
        sourceShowsNsfw(nsfw, id),
        sourceShowsRx(showRx, nsfw, id),
        null,
        SOURCE_PREVIEW_SIZE,
      ),
      enabled: fetchSuggestions,
    })),
  });
  const libraryItems = useMangaLibraryItems();
  const results = fetchSuggestions
    ? remote.flatMap((result, sourceIndex) =>
        (result.data?.items ?? []).slice(0, 4).map((hit, index): SearchSuggestion => ({
          kind: "manga",
          value: hit.title,
          subtitle: sources[sourceIndex]?.name,
          score: 90 - index * 4,
        })),
      )
    : [];
  const recent = history;
  const extraValues = useMemo<SearchExtraValue[]>(
    () =>
      suggest
        ? libraryItems
            .filter((item) => mangaRatingShown(item.rating, nsfw, showRx, item.source))
            .map((item): SearchExtraValue => ({
              kind: "manga",
              value: item.title,
              subtitle: t("manga.library.saved"),
            }))
        : [],
    [libraryItems, nsfw, showRx, suggest, t],
  );
  const suggestions = suggest
    ? getSearchSuggestions(value, {
        history: recent,
        backendSuggestions: results,
        extraValues,
        limit: 8,
      })
    : [];

  const handleSubmitQuery = useCallback<(input: string) => void>(
    (input: string) => {
      const title = input.trim();

      if (title) {
        mangaSearchHistory.set(
          [
            title,
            ...history.filter((entry) => entry.toLocaleLowerCase() !== title.toLocaleLowerCase()),
          ].slice(0, AUTOCOMPLETE_HISTORY_LIMIT),
        );
      }

      const nextPerson = title && person && title === person.name ? person : undefined;
      searchLocalManga(title, nextPerson);
    },
    [history, person],
  );

  const handleSubmit = useCallback<() => void>(
    () => handleSubmitQuery(value),
    [handleSubmitQuery, value],
  );
  const handleSetFocused = useCallback<() => void>(() => setFocused(true), [setFocused]);
  const handleBlur = useCallback<() => void>(() => setFocused(false), [setFocused]);
  const handleRemoveHistory = useCallback<(entry: string) => void>(
    (entry) => mangaSearchHistory.set(history.filter((item) => item !== entry)),
    [history],
  );

  return (
    <MangaSearchField
      onSearch={handleSubmit}
      aria-label={t("manga.search.query")}
      placeholder={t("manga.search.query")}
      value={draft}
      history={recent}
      suggestions={suggestions}
      completion={getInlineCompletion(value, suggestions)}
      onChange={handleSet}
      onFocus={handleSetFocused}
      onBlur={handleBlur}
      onSelectSuggestion={handleSubmitQuery}
      onAcceptCompletion={(next) => mangaSearchDraft.set(next)}
      onRemoveHistory={handleRemoveHistory}
    />
  );
}
