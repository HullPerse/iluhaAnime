import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";

import { useAnilistLocalFilter } from "@/hooks/anilist/local.filter.hook";
import { useAnilistSearch } from "@/hooks/anilist/search.hook";

export function useAnilistSearchState({
  setCurrentList,
}: {
  setCurrentList: Dispatch<SetStateAction<string>>;
}) {
  const {
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleGlobal,
    handleReset,
    handleSeason,
    handleStudio,
    handleTag,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
  } = useAnilistSearch();

  const {
    filter: localFilter,
    selectTag: handleDetailTag,
    selectStudio: handleDetailStudio,
    clear: clearLocalFilter,
    searchGlobally: searchLocalGlobally,
  } = useAnilistLocalFilter({
    global,
    onTag: handleTag,
    onStudio: handleStudio,
  });

  const handleSelectList = useCallback<(name: string) => void>(
    (name: string) => {
      setCurrentList(name);
      clearLocalFilter();

      if (global) handleReset();
    },
    [global, handleReset, clearLocalFilter, setCurrentList],
  );

  const handleGlobalMode = useCallback<() => void>(() => {
    clearLocalFilter();
    handleGlobal();
  }, [handleGlobal, clearLocalFilter]);

  return {
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleReset,
    handleSeason,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
    localFilter,
    handleDetailTag,
    handleDetailStudio,
    clearLocalFilter,
    searchLocalGlobally,
    handleSelectList,
    handleGlobalMode,
  };
}
