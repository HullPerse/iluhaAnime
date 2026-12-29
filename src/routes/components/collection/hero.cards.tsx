import { Button } from "@/components/ui/button.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { AnimeCollectionPage, CollectionItem } from "@/types/api/cards";

import MissingMediaCard from "@/routes/components/collection/missing.media.card.cards";
import BinderPocket from "@/routes/components/collection/pocket.cards";

function CollectionPageHeader({
  onBack,
  t,
  currentPage,
  pageCount,
  mediaCards,
  title,
  data,
  onOpenCard,
  ownedCharacters,
  onRetry,
}: {
  onBack: () => void;
  t: ReturnType<typeof useI18n>["t"];
  currentPage: number;
  pageCount: number;
  mediaCards: CollectionItem[];
  title: string;
  data: AnimeCollectionPage;
  onOpenCard: (card: CollectionItem) => void;
  ownedCharacters: number;
  onRetry: () => void;
}) {
  return (
    <>
      <div className="ui-toolbar shrink-0">
        <Button className="h-6 px-2 text-xs" onClick={onBack}>
          {t("collection.collection.back")}
        </Button>
        <span className="windows95-text ml-auto">
          {t("collection.collection.page", { page: currentPage + 1, pages: pageCount })}
        </span>
      </div>

      <div className="cards-collection-hero">
        <div data-testid="collection-main" className="cards-collection-main-grid">
          {mediaCards.length === 0 ? (
            <MissingMediaCard
              title={title}
              coverUrl={data.coverUrl}
              kind={data.kind === "manga" ? "manga" : "anime"}
            />
          ) : (
            mediaCards.map((card) => (
              <BinderPocket
                key={`main-${card.entityId}-${card.rarity}-${card.variant}`}
                card={card}
                index={0}
                onOpen={onOpenCard}
              />
            ))
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="windows95-text text-text m-0 text-sm font-bold">{title}</h2>
          <p className="windows95-text text-hint m-0 mt-1" data-testid="collection-progress">
            {t("collection.collection.characters.progress", {
              owned: ownedCharacters,
              total: data.rosterTotal,
            })}
          </p>
          {!data.rosterAvailable && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="windows95-text text-hint">
                {t("collection.collection.roster.unavailable")}
              </span>
              <Button className="h-6 px-2 text-xs" onClick={onRetry}>
                {t("collection.retry")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default CollectionPageHeader;
