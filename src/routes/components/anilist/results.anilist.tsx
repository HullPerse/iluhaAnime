import type { EntryLookup } from "@/types/anilist/entries";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import AniListEntryCard from "@/routes/components/anilist/card.anilist";
import type { AniListAnime, AniMedia } from "@/types/anilist/anilist";

import AniListResPager from "@/routes/components/anilist/results.pagination.anilist";

function AniListResults({
  entries,
  entryLookup,
  favouriteIds,
  scoreFormat,
  onSelect,
  scrollRef,
  showPagination,
  pagination,
}: {
  entries: AniMedia[];
  entryLookup: EntryLookup;
  favouriteIds: Set<number>;
  scoreFormat?: AnilistScoreFormat | null;
  onSelect: (anime: AniListAnime) => void;
  scrollRef: React.RefObject<HTMLElement | null>;
  showPagination: boolean;
  pagination: React.ComponentProps<typeof AniListResPager>;
}) {
  return (
    <>
      {entries.length > 0 && (
        <section
          data-scroll-root
          className="scroll-edge-fade windows95-border bg-field flex min-h-0 w-full flex-1 flex-col gap-1 overflow-y-auto border p-1"
          ref={scrollRef}
        >
          {entries.map((item) => (
            <AniListEntryCard
              key={item.id}
              item={item}
              entryLookup={entryLookup}
              isFavorite={favouriteIds.has(item.id)}
              scoreFormat={scoreFormat}
              onClick={onSelect}
            />
          ))}
        </section>
      )}

      {showPagination && <AniListResPager {...pagination} />}
    </>
  );
}

export default AniListResults;
