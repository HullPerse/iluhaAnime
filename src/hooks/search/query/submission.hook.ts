import { useCallback, useMemo } from "react";

import { useSearchField } from "@/hooks/search/field.hook";
import { buildSearchSubmission } from "@/lib/search/query.parse.utils";
import { spellSuggestReason } from "@/lib/search/search.resolve.utils";
import { searchAtoms, setSearchFilters as setFilters } from "@/store/search.store";
import type { SubmitQueryOptions } from "@/types/search/query/controls";
import { useCell } from "@hullperse/hp_utils/react";

export function useSearchSubmission({
  searchParams,
  setSearchParams,
  submittedQuery,
  setSubmittedQuery,
  setRawQuery,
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
      const submission = buildSearchSubmission(query);

      if (Object.keys(submission.filters).length > 0) setFilters(submission.filters);
      setSearchParams(submission.displayQuery);
      setRawQuery(query.trim());

      if (submission.source) {
        setSource(submission.source);
        setNyaaPage(1);
      }

      setSubmittedQuery(submission.serverQuery);
      setSearchRequest((request) => request + 1);
      setMaxPage(Number.POSITIVE_INFINITY);
    },
    [
      setMaxPage,
      setRawQuery,
      setSearchRequest,
      setSearchParams,
      setNyaaPage,
      setSource,
      setSubmittedQuery,
    ],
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
