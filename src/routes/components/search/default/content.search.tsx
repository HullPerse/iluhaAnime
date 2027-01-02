import type { useSearchDefaultView } from "@/hooks/search/default/view.hook";
import type { useSearchQuery } from "@/hooks/search/query.hook";
import { SearchDefaultEmpty } from "@/routes/components/search/default/empty.search";
import SearchErrorBar from "@/routes/components/search/default/error.search";
import { SearchFilterChips } from "@/routes/components/search/default/filter.chips.search";
import SearchFiltersBar from "@/routes/components/search/default/filters/bar.filters";
import SearchPager from "@/routes/components/search/default/pager.search";
import { SearchResultList } from "@/routes/components/search/default/list.search";
import SearchResultsSummary from "@/routes/components/search/default/summary.search";
import DidYouMeanRow from "@/routes/components/search/didyoumean.search";
import SearchFiltersModal from "@/routes/components/search/filters.modal";

export function SearchDefaultContent({
  query,
  view,
}: {
  query: ReturnType<typeof useSearchQuery>;
  view: ReturnType<typeof useSearchDefaultView>;
}) {
  return (
    <>
      <SearchFiltersBar
        sort={query.sortBy}
        direction={query.sortDirection}
        activeFilterCount={query.activeFilterCount}
        onSortChange={query.setSortBy}
        onDirectionChange={query.toggleSortDirection}
        onOpenFilters={view.handleSetShowFilters}
      />
      <SearchFilterChips
        query={query.searchParams}
        filters={query.filters}
        onChange={query.setFilters}
      />

      {query.showFilters && (
        <SearchFiltersModal
          open={query.showFilters}
          filters={query.filters}
          onApply={view.handleSetFilters}
          onReset={query.resetFilters}
          onClose={view.handleClose}
        />
      )}

      {query.isError && (
        <SearchErrorBar
          error={query.error}
          onRetry={view.handleRefetch}
          source={query.resultSource ?? query.source}
        />
      )}
      <DidYouMeanRow
        correction={query.didYouMean}
        query={query.searchParams}
        loading={query.isLoading}
        resultCount={query.data?.length ?? 0}
        onPick={query.applyDidYouMean}
      />

      {query.data && query.data.length > 0 && (
        <SearchResultsSummary
          data={query.data}
          shown={query.displayItems?.length ?? 0}
          isPagedSource={query.isPagedSource}
          page={query.nyaaPage}
          resultsPerPage={query.resultsPerPage}
        />
      )}

      <SearchDefaultEmpty query={query} />

      {query.displayItems && query.displayItems.length > 0 && (
        <SearchResultList
          items={query.displayItems}
          source={query.resultSource ?? query.source}
          loadingMagnet={query.loadingMagnet}
          onCopyMagnet={query.copyMagnetFor}
          onOpenMagnet={query.openMagnetFor}
          onDownload={query.downloadMagnetFor}
          onOpenLink={view.handleOpenLink}
          onOpenDetails={view.handleOpenDetails}
        />
      )}

      {query.isPagedSource && query.displayItems && query.displayItems.length > 0 && (
        <SearchPager
          page={query.nyaaPage}
          pageFull={query.pageFull}
          isLoading={query.isFetching}
          shown={query.displayItems.length}
          resultsPerPage={query.resultsPerPage}
          onPageChange={query.setNyaaPage}
        />
      )}
    </>
  );
}
