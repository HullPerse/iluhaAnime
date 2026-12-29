import { useAlbumCardsView } from "@/hooks/cards/album/view.hook";
import { useI18n } from "@/hooks/i18n.hook";

import AlbumContent from "@/routes/components/collection/album/content.album";
import AlbumFooter from "@/routes/components/collection/album/footer.album";
import CardDetail from "@/routes/components/collection/card.detail.cards";
import CollectionPageCards from "@/routes/components/collection/page.cards";

function AlbumCards() {
  const { t } = useI18n();
  const {
    openCollection,
    selected,
    setSelected,
    scrollRef,
    handleBack,
    mode,
    view,
    infinite,
    search,
    query,
    kind,
    rarity,
    variant,
    activeSort,
    collectionSort,
    collectionSortDir,
    page,
    pageSize,
    binder,
    queryKind,
    collection,
    grid,
    gridCards,
    gridResetKey,
    gridTotal,
    total,
    lastPage,
    from,
    to,
    suggestions,
    onVisibleCardsChange,
    showPagination,
    openCollectionPage,
    resetFilters,
    changeView,
    changeInfinite,
    changeSearch,
    changeKind,
    changeRarity,
    changeVariant,
    changeSort,
    changeSortDir,
  } = useAlbumCardsView();
  const detail =
    selected === null ? null : <CardDetail item={selected} onClose={() => setSelected(null)} />;

  if (openCollection !== null) {
    return (
      <>
        <CollectionPageCards
          animeId={openCollection.id}
          collectionKind={openCollection.kind}
          onBack={handleBack}
          onOpenCard={setSelected}
        />
        {detail}
      </>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AlbumContent
        mode={mode}
        view={view}
        kind={kind}
        rarity={rarity}
        variant={variant}
        activeSort={activeSort}
        search={search}
        suggestions={suggestions}
        changeSearch={changeSearch}
        changeKind={changeKind}
        changeRarity={changeRarity}
        changeVariant={changeVariant}
        changeSort={changeSort}
        changeSortDir={changeSortDir}
        resetFilters={resetFilters}
        changeView={changeView}
        infinite={infinite}
        changeInfinite={changeInfinite}
        scrollRef={scrollRef}
        queryKind={queryKind}
        query={query}
        collection={collection}
        grid={grid}
        gridCards={gridCards}
        gridResetKey={gridResetKey}
        gridTotal={gridTotal}
        total={total}
        page={page}
        collectionSort={collectionSort}
        collectionSortDir={collectionSortDir}
        binder={binder}
        pageSize={pageSize}
        onOpenCard={setSelected}
        openCollectionPage={openCollectionPage}
        onVisibleCardsChange={onVisibleCardsChange}
      />
      <AlbumFooter
        showPagination={showPagination}
        total={total}
        page={page}
        lastPage={lastPage}
        from={from}
        to={to}
        t={t}
        scrollRef={scrollRef}
        detail={detail}
      />
    </div>
  );
}

export default AlbumCards;
