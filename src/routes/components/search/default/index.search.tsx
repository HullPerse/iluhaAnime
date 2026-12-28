import type { Source } from "@/types/search/search";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Search, SearchX } from "lucide-react";
import { useCallback, useMemo } from "react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useSearchQuery } from "@/hooks/search/query.hook";
import { parseTorrentTags } from "@/lib/torrent/torrent.tags.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import type { Anime } from "@/types/torrent/torrent";
import SearchAuthButtons from "@/routes/components/search/auth.search";
import TorrentDetailsModal from "@/routes/components/search/default/details/modal.details";
import SearchErrorBar from "@/routes/components/search/default/error.search";
import { SearchFilterChips } from "@/routes/components/search/default/filter.chips.search";
import SearchFiltersBar from "@/routes/components/search/default/filters/bar.filters";
import SearchPager from "@/routes/components/search/default/pager.search";
import SearchResultItem from "@/routes/components/search/default/result.search";
import SearchResultsSummary from "@/routes/components/search/default/summary.search";
import DidYouMeanRow from "@/routes/components/search/didyoumean.search";
import SearchFiltersModal from "@/routes/components/search/filters.modal";
import SearchSessionModals from "@/routes/components/search/sessions.search";
import type { SearchFilters } from "@/types/search/search";

function SearchDefault() {
  const { t } = useI18n();
  const {
    source,
    resultSource,
    sourceOptions,
    isLoading,
    isFetching,
    searchParams,
    submittedQuery,
    didYouMean,
    applyDidYouMean,
    field,
    handleSearch,
    changeSource,
    sortBy,
    sortDirection,
    setSortBy,
    toggleSortDirection,
    filters,
    setFilters,
    resetFilters,
    activeFilterCount,
    showFilters,
    setShowFilters,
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
    rutrackerAuth,
    nekobtAuth,
    eraiAuth,
    showLogin,
    showEraiLogin,
    showApiModal,
    setShowLogin,
    setShowEraiLogin,
    setShowApiModal,
    handleLogout,
    handleNekoBtLogout,
    handleEraiLogout,
    onAuthenticated,
    magnets,
    loadingMagnet,
    copyMagnetFor,
    openMagnetFor,
    downloadMagnetFor,
    selectedTorrent,
    setSelectedTorrent,
  } = useSearchQuery();

  const highlightRanges = useMemo<{ start: number; end: number }[]>(() => {
    if (didYouMean && searchParams === submittedQuery) {
      return [{ start: 0, end: searchParams.length }];
    }

    return parseTorrentTags(searchParams).tags.map((tag) => ({
      start: tag.start,
      end: tag.end,
    }));
  }, [didYouMean, searchParams, submittedQuery]);
  const handleOpenLink = useCallback<(item: Anime) => Promise<void>>(async (item: Anime) => {
    const [, error] = await attempt(openUrl(item.link));

    if (error) console.warn("openUrl failed", error);
  }, []);
  const handleOpenDetails = useCallback<(item: Anime) => void>(
    (item: Anime) => setSelectedTorrent({ item, source: resultSource ?? source }),
    [resultSource, source, setSelectedTorrent],
  );
  const renderResult = (item: Anime, index: number) => (
    <SearchResultItem
      key={`${item.link}-${index}`}
      item={item}
      source={resultSource ?? source}
      busy={loadingMagnet[item.link] ?? false}
      onCopyMagnet={copyMagnetFor}
      onOpenMagnet={openMagnetFor}
      onDownload={downloadMagnetFor}
      onOpenLink={handleOpenLink}
      onOpenDetails={handleOpenDetails}
    />
  );

  const handleChangeSource = useCallback<(v: Source) => void>(
    (v) => changeSource(v),
    [changeSource],
  );
  const handleSetShowLogin = useCallback<() => void>(() => setShowLogin(true), [setShowLogin]);
  const handleSetShowApiModal = useCallback<() => void>(
    () => setShowApiModal(true),
    [setShowApiModal],
  );
  const handleEraiLoginOpen = useCallback<() => void>(
    () => setShowEraiLogin(true),
    [setShowEraiLogin],
  );
  const handleSetShowFilters = useCallback<() => void>(
    () => setShowFilters(true),
    [setShowFilters],
  );
  const handleSetFilters = useCallback<(f: SearchFilters) => void>(
    (f: SearchFilters) => setFilters(f),
    [setFilters],
  );
  const handleClose = useCallback<() => void>(() => setShowFilters(false), [setShowFilters]);
  const handleRefetch = useCallback<() => void>(() => refetch(), [refetch]);
  const handleCopyMagnetFor = useCallback<(item: Anime) => void>(
    (item) => copyMagnetFor(item),
    [copyMagnetFor],
  );
  const handleOpenMagnetFor = useCallback<(item: Anime) => void>(
    (item) => openMagnetFor(item),
    [openMagnetFor],
  );
  const handleDownload = useCallback<(item: Anime) => Promise<void>>(
    async (item) => {
      setSelectedTorrent(null);
      await downloadMagnetFor(item);
    },
    [setSelectedTorrent, downloadMagnetFor],
  );

  return (
    <div className="flex h-full w-full flex-col gap-1">
      <renderParts.part1
        t={t}
        field={field}
        highlightRanges={highlightRanges}
        handleSearch={handleSearch}
        sourceOptions={sourceOptions}
        isFetching={isFetching}
        source={source}
        handleChangeSource={handleChangeSource}
        rutrackerAuth={rutrackerAuth}
        nekobtAuth={nekobtAuth}
        eraiAuth={eraiAuth}
        handleSetShowLogin={handleSetShowLogin}
        handleSetShowApiModal={handleSetShowApiModal}
        handleEraiLoginOpen={handleEraiLoginOpen}
        handleLogout={handleLogout}
        handleNekoBtLogout={handleNekoBtLogout}
        handleEraiLogout={handleEraiLogout}
        sortBy={sortBy}
        sortDirection={sortDirection}
        activeFilterCount={activeFilterCount}
        setSortBy={setSortBy}
        toggleSortDirection={toggleSortDirection}
        handleSetShowFilters={handleSetShowFilters}
        searchParams={searchParams}
        filters={filters}
        setFilters={setFilters}
        showFilters={showFilters}
        handleSetFilters={handleSetFilters}
        resetFilters={resetFilters}
        handleClose={handleClose}
        isError={isError}
        error={error}
        handleRefetch={handleRefetch}
        didYouMean={didYouMean}
        isLoading={isLoading}
        data={data}
        applyDidYouMean={applyDidYouMean}
        displayItems={displayItems}
        isPagedSource={isPagedSource}
        nyaaPage={nyaaPage}
        resultsPerPage={resultsPerPage}
        renderResult={renderResult}
        pageFull={pageFull}
        setNyaaPage={setNyaaPage}
      />

      <renderParts.part2
        showLogin={showLogin}
        showEraiLogin={showEraiLogin}
        showApiModal={showApiModal}
        setShowLogin={setShowLogin}
        setShowEraiLogin={setShowEraiLogin}
        setShowApiModal={setShowApiModal}
        onAuthenticated={onAuthenticated}
        selectedTorrent={selectedTorrent}
        magnets={magnets}
        loadingMagnet={loadingMagnet}
        setSelectedTorrent={setSelectedTorrent}
        handleCopyMagnetFor={handleCopyMagnetFor}
        handleOpenMagnetFor={handleOpenMagnetFor}
        handleDownload={handleDownload}
      />
    </div>
  );
}

export default SearchDefault;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderSearchEmpty({
  data,
  isLoading,
  isError,
  displayItems,
  t,
}: {
  data: import("@/types/torrent/torrent").Anime[] | undefined;
  isLoading: boolean;
  isError: boolean;
  displayItems: import("@/types/torrent/torrent").Anime[] | undefined;
  t: ReturnType<typeof useI18n>["t"];
}) {
  if (!data && !isLoading && !isError) {
    return (
      <EmptyState
        icon={Search}
        title={t("search.empty.title")}
        hint={t("search.empty.hint")}
        framed={false}
      />
    );
  }

  const noResults = data !== undefined && !isLoading && !isError && displayItems?.length === 0;

  if (noResults) {
    return <EmptyState icon={SearchX} title={t("common.no.results")} framed={false} />;
  }

  return null;
}

function renderPart1({
  t,
  field,
  highlightRanges,
  handleSearch,
  sourceOptions,
  isFetching,
  source,
  handleChangeSource,
  rutrackerAuth,
  nekobtAuth,
  eraiAuth,
  handleSetShowLogin,
  handleSetShowApiModal,
  handleEraiLoginOpen,
  handleLogout,
  handleNekoBtLogout,
  handleEraiLogout,
  sortBy,
  sortDirection,
  activeFilterCount,
  setSortBy,
  toggleSortDirection,
  handleSetShowFilters,
  searchParams,
  filters,
  setFilters,
  showFilters,
  handleSetFilters,
  resetFilters,
  handleClose,
  isError,
  error,
  handleRefetch,
  didYouMean,
  isLoading,
  data,
  applyDidYouMean,
  displayItems,
  isPagedSource,
  nyaaPage,
  resultsPerPage,
  renderResult,
  pageFull,
  setNyaaPage,
}: {
  t: ReturnType<typeof useI18n>["t"];
  field: import("@/types/search/search").SearchField;
  highlightRanges: { start: number; end: number }[];
  handleSearch: () => void;
  sourceOptions: { value: import("@/types/search/search").Source; label: string }[];
  isFetching: boolean;
  source: import("@/types/search/search").Source;
  handleChangeSource: (v: import("@/types/search/search").Source) => void;
  rutrackerAuth: boolean;
  nekobtAuth: boolean;
  eraiAuth: boolean;
  handleSetShowLogin: () => void;
  handleSetShowApiModal: () => void;
  handleEraiLoginOpen: () => void;
  handleLogout: () => Promise<void>;
  handleNekoBtLogout: () => Promise<void>;
  handleEraiLogout: () => Promise<void>;
  sortBy: import("@/types/search/search").SortKey;
  sortDirection: import("@/types/search/search").SortDirection;
  activeFilterCount: number;
  setSortBy: (sort: import("@/types/search/search").SortKey) => void;
  toggleSortDirection: () => void;
  handleSetShowFilters: () => void;
  searchParams: string;
  filters: import("@/types/search/search").SearchFilters;
  setFilters: (filters: Partial<import("@/types/search/search").SearchFilters>) => void;
  showFilters: boolean;
  handleSetFilters: (f: import("@/types/search/search").SearchFilters) => void;
  resetFilters: () => void;
  handleClose: () => void;
  isError: boolean;
  error: unknown;
  handleRefetch: () => void;
  didYouMean: string | null;
  isLoading: boolean;
  data: import("@/types/torrent/torrent").Anime[] | undefined;
  applyDidYouMean: () => void;
  displayItems: import("@/types/torrent/torrent").Anime[] | undefined;
  isPagedSource: boolean;
  nyaaPage: number;
  resultsPerPage: number;
  renderResult: (item: import("@/types/torrent/torrent").Anime, index: number) => React.JSX.Element;
  pageFull: boolean;
  setNyaaPage: (page: number) => void;
}) {
  return (
    <>
      <section className="ui-toolbar ui-panel w-full flex-row">
        <div className="relative flex flex-1 items-center justify-center gap-1">
          <InlineAutoInput
            placeholder={t("search.find.placeholder")}
            className="h-9 font-bold"
            data-main-search
            {...field.inputProps}
            highlightRanges={highlightRanges}
          />
        </div>
        <Button
          variant="default"
          size="icon"
          hint={t("search.find.submit")}
          onClick={handleSearch}
          disabled={sourceOptions.length === 0}
          loading={isFetching}
        >
          <Search className="pointer-events-none" />
        </Button>
        <span className="ui-toolbar-separator" aria-hidden />
        <Select
          className="h-9 max-w-30 min-w-30"
          value={source}
          onChange={handleChangeSource}
          options={sourceOptions}
          disabled={sourceOptions.length === 0}
        />
        <SearchAuthButtons
          source={source}
          rutrackerAuth={rutrackerAuth}
          nekobtAuth={nekobtAuth}
          eraiAuth={eraiAuth}
          onLoginOpen={handleSetShowLogin}
          onApiModalOpen={handleSetShowApiModal}
          onEraiLoginOpen={handleEraiLoginOpen}
          onLogout={handleLogout}
          onNekoBtLogout={handleNekoBtLogout}
          onEraiLogout={handleEraiLogout}
        />
      </section>

      <SearchFiltersBar
        sort={sortBy}
        direction={sortDirection}
        activeFilterCount={activeFilterCount}
        onSortChange={setSortBy}
        onDirectionChange={toggleSortDirection}
        onOpenFilters={handleSetShowFilters}
      />
      <SearchFilterChips query={searchParams} filters={filters} onChange={setFilters} />

      {showFilters && (
        <SearchFiltersModal
          open={showFilters}
          filters={filters}
          onApply={handleSetFilters}
          onReset={resetFilters}
          onClose={handleClose}
        />
      )}

      {isError && <SearchErrorBar error={error} onRetry={handleRefetch} />}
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

      {renderSearchEmpty({ data, isLoading, isError, displayItems, t })}

      {displayItems && displayItems.length > 0 && (
        <section
          data-scroll-root
          className="flex min-h-0 w-full flex-1 flex-col gap-1 overflow-y-auto p-0.5"
        >
          {displayItems.map(renderResult)}
        </section>
      )}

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

function renderPart2({
  showLogin,
  showEraiLogin,
  showApiModal,
  setShowLogin,
  setShowEraiLogin,
  setShowApiModal,
  onAuthenticated,
  selectedTorrent,
  magnets,
  loadingMagnet,
  setSelectedTorrent,
  handleCopyMagnetFor,
  handleOpenMagnetFor,
  handleDownload,
}: {
  showLogin: boolean;
  showEraiLogin: boolean;
  showApiModal: boolean;
  setShowLogin: (open: boolean) => void;
  setShowEraiLogin: (open: boolean) => void;
  setShowApiModal: (open: boolean) => void;
  onAuthenticated: () => void;
  selectedTorrent: import("@/types/search/search").SelectedSearchTorrent | null;
  magnets: Record<string, string>;
  loadingMagnet: Record<string, boolean>;
  setSelectedTorrent: (
    selection: import("@/types/search/search").SelectedSearchTorrent | null,
  ) => void;
  handleCopyMagnetFor: (item: import("@/types/torrent/torrent").Anime) => void;
  handleOpenMagnetFor: (item: import("@/types/torrent/torrent").Anime) => void;
  handleDownload: (item: import("@/types/torrent/torrent").Anime) => Promise<void>;
}) {
  return (
    <>
      <SearchSessionModals
        showLogin={showLogin}
        showEraiLogin={showEraiLogin}
        showApiModal={showApiModal}
        setShowLogin={setShowLogin}
        setShowEraiLogin={setShowEraiLogin}
        setShowApiModal={setShowApiModal}
        onAuthenticated={onAuthenticated}
      />
      {selectedTorrent && (
        <TorrentDetailsModal
          item={selectedTorrent.item}
          source={selectedTorrent.source}
          magnets={magnets}
          loadingMagnet={loadingMagnet}
          onClose={() => setSelectedTorrent(null)}
          onCopyMagnet={handleCopyMagnetFor}
          onOpenMagnet={handleOpenMagnetFor}
          onDownload={handleDownload}
        />
      )}
    </>
  );
}
