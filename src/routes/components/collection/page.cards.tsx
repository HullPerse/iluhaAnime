import { Button } from "@/components/ui/button.component";
import { useBinderColumns } from "@/hooks/cards/binder.columns.hook";
import { useCardsAnimeCollect } from "@/hooks/cards/queries.hook";
import { useCollectionRoster } from "@/hooks/cards/collection.roster.hook";
import { useI18n } from "@/hooks/i18n.hook";
import type { CollectionItem } from "@/types/api/cards";

import CollectionPageHeader from "@/routes/components/collection/hero.cards";
import CollectionPageNav from "@/routes/components/collection/pager.cards";
import CollectionRoster from "@/routes/components/collection/roster.cards";

function CollectionPageCards({
  animeId,
  collectionKind,
  onBack,
  onOpenCard,
}: {
  animeId: number;
  collectionKind: "anime" | "manga";
  onBack: () => void;
  onOpenCard: (card: CollectionItem) => void;
}) {
  const { t } = useI18n();
  const collection = useCardsAnimeCollect(animeId, collectionKind);
  const { ref: binderRef, columns } = useBinderColumns(undefined, collection.data !== undefined);
  const pageSize = columns * 3;
  const collectionData = collection.data;
  const rosterView = useCollectionRoster(animeId, collectionKind, collectionData, pageSize);
  const { roster, slots, pageCount, currentPage } = rosterView;

  if (collection.isPending) {
    return <p className="windows95-text text-hint p-2">{t("collection.loading")}</p>;
  }

  if (collection.isError || collectionData === undefined) {
    return (
      <div className="flex flex-col items-center gap-2 p-6">
        <span className="windows95-text text-destructive text-center" role="alert">
          {t("collection.error")}
        </span>
        <div className="flex gap-1">
          <Button onClick={onBack}>{t("collection.collection.back")}</Button>
          <Button onClick={() => collection.refetch()}>{t("collection.retry")}</Button>
        </div>
      </div>
    );
  }

  const data = collectionData;
  const title = data.title.trim() === "" ? `Anime #${data.animeId}` : data.title;
  const mediaCards = data.items.filter((item) => item.kind === data.kind);
  const characterItems = data.items.filter((item) => item.kind === "character");
  const ownedCharacters = new Set(characterItems.map((item) => item.entityId)).size;
  const pageSlots = slots.slice(currentPage * pageSize, currentPage * pageSize + pageSize);
  const rosterById = new Map(roster.map((character) => [character.entityId, character]));

  return (
    <div
      ref={binderRef}
      data-testid="anime-collection-page"
      className="scroll-edge-fade flex min-h-0 [scrollbar-gutter:stable] flex-col overflow-x-clip overflow-y-auto"
    >
      <CollectionPageHeader
        onBack={onBack}
        t={t}
        currentPage={currentPage}
        pageCount={pageCount}
        mediaCards={mediaCards}
        title={title}
        data={data}
        onOpenCard={onOpenCard}
        ownedCharacters={ownedCharacters}
        onRetry={() => collection.refetch()}
      />
      <CollectionRoster
        onOpenCard={onOpenCard}
        columns={columns}
        pageSize={pageSize}
        pageSlots={pageSlots}
        rosterById={rosterById}
        rosterView={rosterView}
      />
      <CollectionPageNav
        pageCount={pageCount}
        currentPage={currentPage}
        onGoToPage={(index) => rosterView.goToPage(index)}
        t={t}
      />
    </div>
  );
}

export default CollectionPageCards;
