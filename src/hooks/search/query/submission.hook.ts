import { useCallback, useMemo } from "react";

import { useSearchField } from "@/hooks/search/field.hook";
import { spellSuggestReason } from "@/lib/search/search.resolve.utils";
import { parseTorrentTags, torrentTagsToFilters } from "@/lib/torrent/torrent.tags.utils";
import { searchAtoms, setSearchFilters as setFilters } from "@/store/search.store";
import type { SubmitQueryOptions } from "@/types/search/query/controls";
import { useCell } from "@hullperse/hp_utils/react";

export function useSearchSubmission({
  searchParams,
  setSearchParams,
  submittedQuery,
  setSubmittedQuery,
  setSearchRequest,
  setSource,
  setNyaaPage,
  setMaxPage,
  isLoading,
  data,
  searchSymSpellEnabled,
}: SubmitQueryOptions) {
  const applySubmitQuery = useCallback<(query: string) => void>(
    (query: string) => {
      const { cleanQuery, tags } = parseTorrentTags(query);
      const text = cleanQuery || query.trim();

      if (tags.length > 0) {
        const mapped = torrentTagsToFilters(tags);

        if (Object.keys(mapped.filters).length > 0) setFilters(mapped.filters);
        setSearchParams(text);

        if (mapped.source) {
          setSource(mapped.source);
          setNyaaPage(1);
        }
      }

      setSubmittedQuery(text);
      setSearchRequest((request) => request + 1);
      setMaxPage(Number.POSITIVE_INFINITY);
    },
    [setMaxPage, setSearchRequest, setSearchParams, setNyaaPage, setSource, setSubmittedQuery],
  );
  const field = useSearchField({
    scope: "torrent",
    query: searchParams,
    setQuery: setSearchParams,
    onSubmit: (query) => {
      applySubmitQuery(query);
    },
  });
  const animeIndex = useCell(searchAtoms.animeIndex);
  const searchHistory = useCell(searchAtoms.history);
  const didYouMean = useMemo<string | null>(() => {
    if (!submittedQuery || isLoading || (data?.length ?? 0) > 0) return null;

    return (
      spellSuggestReason(submittedQuery, {
        animeIndex,
        history: searchHistory,
        symSpell: searchSymSpellEnabled,
      })?.correction ?? null
    );
  }, [submittedQuery, isLoading, data, searchHistory, animeIndex, searchSymSpellEnabled]);
  const applyDidYouMean = () => {
    if (!didYouMean) return;
    setSearchParams(didYouMean);
    applySubmitQuery(didYouMean);
  };

  return { field, didYouMean, applyDidYouMean };
}
