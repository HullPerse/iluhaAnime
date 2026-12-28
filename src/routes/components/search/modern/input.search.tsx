import type { Source } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";
import { cn } from "cn";
import { Filter, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, type Ref } from "react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useSearchQuery } from "@/hooks/search/query.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { buildShadow } from "@/lib/graphics/wallpaper.utils";
import SearchAuthButtons from "@/routes/components/search/auth.search";
import TorrentDetailsModal from "@/routes/components/search/default/details/modal.details";
import SearchFiltersModal from "@/routes/components/search/filters.modal";
import SearchSessionModals from "@/routes/components/search/sessions.search";
import { settingsAtoms } from "@/store/settings.store";
import type { SearchFilters } from "@/types/search/search";

import ModernResults from "@/routes/components/search/modern/results.modern";

function InputSearch({
  onDockedChange,
  panelRef,
}: {
  onDockedChange?: (docked: boolean) => void;
  panelRef?: Ref<HTMLElement>;
}) {
  const { t } = useI18n();
  const controller = useSearchQuery();
  const searchShadow = useCell(settingsAtoms.searchShadow);
  const {
    field,
    handleSearch,
    resetSearch,
    isFetching,
    submittedQuery,
    didYouMean,
    source,
    searchParams,
    sourceOptions,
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
    data,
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
  } = controller;

  const docked = data !== undefined || isError;

  const highlightRanges = useMemo<{ start: number; end: number }[] | undefined>(
    () =>
      didYouMean && searchParams === submittedQuery
        ? [{ start: 0, end: searchParams.length }]
        : undefined,
    [didYouMean, searchParams, submittedQuery],
  );

  useEffect(() => {
    onDockedChange?.(docked);
  }, [docked, onDockedChange]);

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
  const handleChangeSource = useCallback<(v: Source) => void>(
    (v) => changeSource(v),
    [changeSource],
  );
  const handleSetFilters = useCallback<(f: SearchFilters) => void>(
    (f: SearchFilters) => setFilters(f),
    [setFilters],
  );
  const handleClose = useCallback<() => void>(() => setShowFilters(false), [setShowFilters]);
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
    <section
      ref={panelRef}
      className={cn(
        "bg-primary windows95-active-border search-dock-motion absolute left-1/2 z-(--z-panel) flex w-xl -translate-x-1/2 flex-col transition-[top,translate] duration-200 ease-out",
        docked ? "top-2 bottom-2 translate-y-0" : "top-1/2 translate-y-1/2",
      )}
      style={{ boxShadow: buildShadow(searchShadow) }}
    >
      <renderParts.part1
        t={t}
        source={source}
        rutrackerAuth={rutrackerAuth}
        nekobtAuth={nekobtAuth}
        eraiAuth={eraiAuth}
        handleSetShowLogin={handleSetShowLogin}
        handleSetShowApiModal={handleSetShowApiModal}
        handleEraiLoginOpen={handleEraiLoginOpen}
        handleLogout={handleLogout}
        handleNekoBtLogout={handleNekoBtLogout}
        handleEraiLogout={handleEraiLogout}
        resetSearch={resetSearch}
        submittedQuery={submittedQuery}
        searchParams={searchParams}
        selectedTorrent={selectedTorrent}
      />
      <renderParts.part2
        t={t}
        docked={docked}
        field={field}
        highlightRanges={highlightRanges}
        handleSetShowFilters={handleSetShowFilters}
        activeFilterCount={activeFilterCount}
        source={source}
        handleChangeSource={handleChangeSource}
        sourceOptions={sourceOptions}
        handleSearch={handleSearch}
        isFetching={isFetching}
        controller={controller}
        showFilters={showFilters}
        filters={filters}
        handleSetFilters={handleSetFilters}
        resetFilters={resetFilters}
        handleClose={handleClose}
        sortBy={sortBy}
        sortDirection={sortDirection}
        setSortBy={setSortBy}
        toggleSortDirection={toggleSortDirection}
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
    </section>
  );
}

export default InputSearch;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  source,
  rutrackerAuth,
  nekobtAuth,
  eraiAuth,
  handleSetShowLogin,
  handleSetShowApiModal,
  handleEraiLoginOpen,
  handleLogout,
  handleNekoBtLogout,
  handleEraiLogout,
  resetSearch,
  submittedQuery,
  searchParams,
  selectedTorrent,
}: {
  t: ReturnType<typeof useI18n>["t"];
  source: import("@/types/search/search").Source;
  rutrackerAuth: boolean;
  nekobtAuth: boolean;
  eraiAuth: boolean;
  handleSetShowLogin: () => void;
  handleSetShowApiModal: () => void;
  handleEraiLoginOpen: () => void;
  handleLogout: () => Promise<void>;
  handleNekoBtLogout: () => Promise<void>;
  handleEraiLogout: () => Promise<void>;
  resetSearch: () => void;
  submittedQuery: string;
  searchParams: string;
  selectedTorrent: import("@/types/search/search").SelectedSearchTorrent | null;
}) {
  return (
    <section className="ui-titlebar w-full justify-between">
      <div className="flex min-w-0 flex-row items-center gap-1">
        <ImageComponent src="/images/w98_search_directory.ico" alt="" className="size-4 shrink-0" />
        <span className="windows95-text text-title-text line-clamp-1 font-bold">
          {t("search.title")}
        </span>
      </div>
      <div className="flex shrink-0 flex-row items-center gap-0.5">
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
          layout="titlebar"
        />

        <Button
          variant="default"
          size="icon"
          className="size-4"
          hint={t("search.find.reset")}
          onClick={resetSearch}
          disabled={submittedQuery === "" && searchParams === "" && selectedTorrent === null}
        >
          <X className="size-3" />
        </Button>
      </div>
    </section>
  );
}

function renderPart2({
  t,
  docked,
  field,
  highlightRanges,
  handleSetShowFilters,
  activeFilterCount,
  source,
  handleChangeSource,
  sourceOptions,
  handleSearch,
  isFetching,
  controller,
  showFilters,
  filters,
  handleSetFilters,
  resetFilters,
  handleClose,
  sortBy,
  sortDirection,
  setSortBy,
  toggleSortDirection,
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
  t: ReturnType<typeof useI18n>["t"];
  docked: boolean;
  field: import("@/types/search/search").SearchField;
  highlightRanges: { start: number; end: number }[] | undefined;
  handleSetShowFilters: () => void;
  activeFilterCount: number;
  source: import("@/types/search/search").Source;
  handleChangeSource: (v: import("@/types/search/search").Source) => void;
  sourceOptions: { value: import("@/types/search/search").Source; label: string }[];
  handleSearch: () => void;
  isFetching: boolean;
  controller: import("@/types/search/search").SearchQueryController;
  showFilters: boolean;
  filters: import("@/types/search/search").SearchFilters;
  handleSetFilters: (f: import("@/types/search/search").SearchFilters) => void;
  resetFilters: () => void;
  handleClose: () => void;
  sortBy: import("@/types/search/search").SortKey;
  sortDirection: import("@/types/search/search").SortDirection;
  setSortBy: (sort: import("@/types/search/search").SortKey) => void;
  toggleSortDirection: () => void;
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
      <section className="windows95-active-border bg-primary flex min-h-0 w-full flex-1 flex-col gap-2 p-1">
        <div className="relative flex items-center justify-center gap-1">
          <InlineAutoInput
            placeholder={t("search.find.placeholder")}
            className="h-9 font-bold"
            placement={docked ? "below" : "above"}
            data-main-search
            {...field.inputProps}
            highlightRanges={highlightRanges}
          />
        </div>
        <div className="flex w-full flex-row items-center justify-between gap-1">
          <section className="flex min-w-0 flex-row items-center gap-1">
            <Button
              variant="default"
              size="icon"
              className="relative"
              hint={t("search.filters.title")}
              onClick={handleSetShowFilters}
            >
              <Filter className="pointer-events-none" />
              {activeFilterCount > 0 && (
                <span className="bg-secondary text-title-text absolute -top-1 -right-1 flex min-h-4 min-w-4 items-center justify-center px-0.5 text-xs leading-none">
                  {activeFilterCount}
                </span>
              )}
            </Button>
            <Select
              className="h-9 max-w-30 min-w-30"
              value={source}
              onChange={handleChangeSource}
              options={sourceOptions}
              disabled={sourceOptions.length === 0}
            />
          </section>
          <section className="flex shrink-0 flex-row items-center gap-1">
            <Button
              variant="default"
              size="icon"
              hint={t("search.find.submit")}
              onClick={handleSearch}
              disabled={sourceOptions.length === 0 || !field.deferredQuery}
              loading={isFetching}
            >
              <Search className="pointer-events-none" />
            </Button>
          </section>
        </div>
        <div
          className={cn(
            "search-dock-motion grid min-h-0 flex-1 transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
            docked ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="flex min-h-0 flex-col gap-1 overflow-hidden">
            <ModernResults controller={controller} />
          </div>
        </div>
      </section>

      {showFilters && (
        <SearchFiltersModal
          open={showFilters}
          filters={filters}
          onApply={handleSetFilters}
          onReset={resetFilters}
          onClose={handleClose}
          sort={sortBy}
          direction={sortDirection}
          onSortChange={setSortBy}
          onDirectionChange={toggleSortDirection}
        />
      )}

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
