import type { AlbumContentProps } from "@/types/ui/album";
import type { CollectionItem } from "@/types/api/cards";

import AlbumBody from "@/routes/components/collection/album/body.album";
import AlbumToolbar from "@/routes/components/collection/album/toolbar.album";

function albumGridBody(
  grid: AlbumContentProps["grid"],
  gridCards: CollectionItem[],
  gridResetKey: string,
  infinite: boolean,
  gridTotal: number,
) {
  return {
    isPending: grid.isPending,
    isError: grid.isError,
    cards: gridCards,
    hasNextPage: grid.hasNextPage,
    isFetchingNextPage: grid.isFetchingNextPage,
    onLoadMore: grid.fetchNextPage,
    onRetry: grid.refetch,
    resetKey: gridResetKey,
    infinite,
    total: gridTotal,
  };
}

function AlbumContent({
  mode,
  view,
  kind,
  rarity,
  variant,
  activeSort,
  search,
  suggestions,
  changeSearch,
  changeKind,
  changeRarity,
  changeVariant,
  changeSort,
  changeSortDir,
  resetFilters,
  changeView,
  infinite,
  changeInfinite,
  scrollRef,
  queryKind,
  query,
  collection,
  grid,
  gridCards,
  gridResetKey,
  gridTotal,
  total,
  page,
  collectionSort,
  collectionSortDir,
  binder,
  pageSize,
  onOpenCard,
  openCollectionPage,
  onVisibleCardsChange,
}: AlbumContentProps) {
  return (
    <>
      <AlbumToolbar
        mode={mode}
        view={view}
        kind={kind}
        rarity={rarity}
        variant={variant}
        sort={activeSort.sort}
        sortDir={activeSort.sortDir}
        search={search}
        suggestions={suggestions}
        onSearch={changeSearch}
        onKind={changeKind}
        onRarity={changeRarity}
        onVariant={changeVariant}
        onSort={changeSort}
        onSortDir={changeSortDir}
        onReset={resetFilters}
        onView={changeView}
        infinite={infinite}
        onInfinite={changeInfinite}
      />
      <div
        ref={scrollRef}
        className="scroll-edge-fade min-h-0 flex-1 [scrollbar-gutter:stable] overflow-x-clip overflow-y-auto p-2"
      >
        <AlbumBody
          mode={mode}
          view={view}
          hasFilters={queryKind !== null || rarity !== null || variant !== null || query !== ""}
          collection={collection}
          grid={albumGridBody(grid, gridCards, gridResetKey, infinite, gridTotal)}
          scrollRef={scrollRef}
          total={total}
          page={page}
          collectionSort={collectionSort}
          collectionSortDir={collectionSortDir}
          columns={binder.columns}
          pageSize={pageSize}
          onRetry={() => collection.refetch()}
          onOpen={onOpenCard}
          onOpenCollection={openCollectionPage}
          onVisibleCardsChange={onVisibleCardsChange}
        />
      </div>
    </>
  );
}

export default AlbumContent;
