import type { useCollectionRoster } from "@/hooks/cards/collection.roster.hook";
import type { CollectionItem, RosterCharacter } from "@/types/api/cards";
import type { CollectionSlot } from "@/types/ui/collection";

import CollectionSilhouette from "@/routes/components/collection/silhouette.cards";
import BinderPocket from "@/routes/components/collection/pocket.cards";
import RosterFooter from "@/routes/components/collection/roster.footer.cards";

function CollectionRoster({
  onOpenCard,
  columns,
  pageSize,
  pageSlots,
  rosterById,
  rosterView,
}: {
  onOpenCard: (card: CollectionItem) => void;
  columns: number;
  pageSize: number;
  pageSlots: CollectionSlot[];
  rosterById: Map<number, RosterCharacter>;
  rosterView: ReturnType<typeof useCollectionRoster>;
}) {
  return (
    <>
      <div className="cards-binder" aria-busy={rosterView.loading}>
        <div className="cards-binder-rings" aria-hidden>
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
        <div className="cards-binder-sheet">
          <div
            className="cards-binder-page cards-binder-grid"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: pageSize }, (_, index) => {
              const slot = pageSlots[index];

              if (slot === undefined) {
                return <BinderPocket key={`empty-${index}`} card={null} index={index} />;
              }

              if (slot.kind === "owned") {
                return (
                  <BinderPocket
                    key={`owned-${slot.card.kind}-${slot.card.entityId}-${slot.card.rarity}-${slot.card.variant}`}
                    card={slot.card}
                    index={index}
                    onOpen={onOpenCard}
                  />
                );
              }

              const character = rosterById.get(slot.entityId);

              return character === undefined ? (
                <BinderPocket key={`missing-${slot.entityId}`} card={null} index={index} />
              ) : (
                <CollectionSilhouette key={`missing-${slot.entityId}`} character={character} />
              );
            })}
          </div>
        </div>
      </div>

      <RosterFooter
        hasMore={rosterView.hasMore}
        failed={rosterView.failed}
        loading={rosterView.loading}
        disabled={rosterView.busy}
        onRetry={async () => {
          await rosterView.retry();
        }}
        onMore={() => rosterView.requestMore()}
      />
    </>
  );
}

export default CollectionRoster;
