import { SearchX } from "lucide-react";
import { useCallback } from "react";

import { EmptyState } from "@/components/shared/state/empty.state";
import { useI18n } from "@/hooks/i18n.hook";
import SearchErrorBar from "@/routes/components/search/default/error.search";
import { SearchFilterChips } from "@/routes/components/search/default/filter.chips.search";
import SearchPager from "@/routes/components/search/default/pager.search";
import SearchResultsSummary from "@/routes/components/search/default/summary.search";
import DidYouMeanRow from "@/routes/components/search/didyoumean.search";
import ModernResultsList from "@/routes/components/search/modern/results.list.modern";
import type { SearchQueryController } from "@/types/search/search";

function ModernResults({ controller }: { controller: SearchQueryController }) {
  const { t } = useI18n();
  const {
    isLoading,
    isFetching,
    searchParams,
    didYouMean,
    applyDidYouMean,
    filters,
    setFilters,
    isError,
    error,
    refetch,
    data,
    displayItems,
    isPagedSource,
    pageFull,
    nyaaPage,
    setNyaaPage,
    resultsPerPage,
    source,
    resultSource,
  } = controller;
  const resolvedSource = resultSource ?? source;
  const handleRefetch = useCallback<() => void>(() => refetch(), [refetch]);

  return (
    <>
      <SearchFilterChips query={searchParams} filters={filters} onChange={setFilters} />
      {isError && <SearchErrorBar error={error} onRetry={handleRefetch} source={resolvedSource} />}
      <DidYouMeanRow
        correction={didYouMean}
        query={searchParams}
        loading={isLoading}
        resultCount={data?.length ?? 0}
        onPick={applyDidYouMean}
      />
      {data && data.length > 0 && (
        <SearchResultsSummary
          data={data}
          shown={displayItems?.length ?? 0}
          isPagedSource={isPagedSource}
          page={nyaaPage}
          resultsPerPage={resultsPerPage}
        />
      )}
      {data && !isLoading && !isError && displayItems?.length === 0 && (
        <EmptyState icon={SearchX} title={t("common.no.results")} className="p-3" />
      )}
      <ModernResultsList controller={controller} />
      {isPagedSource && displayItems && displayItems.length > 0 && (
        <SearchPager
          page={nyaaPage}
          pageFull={pageFull}
          isLoading={isFetching}
          shown={displayItems.length}
          resultsPerPage={resultsPerPage}
          onPageChange={setNyaaPage}
        />
      )}
    </>
  );
}

export default ModernResults;
