import BrowseAnimeModal from "@/routes/components/anilist/browse.anilist";
import FiltersModal from "@/routes/components/anilist/filters.anilist";
import PrefetchRelationModal from "@/routes/components/anilist/prefetch/modal.prefetch";
import StatsModal from "@/routes/components/anilist/stats.anilist";
import type { ExploreModalsProps } from "@/types/anilist/secondary";

function AniListExploreModals({
  views,
  filters,
  isLocalFilters,
  onFiltersApply,
  onFiltersReset,
  onFiltersClose,
  onFiltersRandom,
  randomPending,
  discovery,
  entryLookup,
  detail,
  lists,
  userId,
  scoreFormat,
  onStatsClose,
  onBrowseClose,
  animeIds,
  onPrefetchClose,
}: ExploreModalsProps) {
  return (
    <>
      <FiltersModal
        open={views.filters}
        filters={filters}
        isLocal={isLocalFilters}
        onApply={onFiltersApply}
        onReset={onFiltersReset}
        onClose={onFiltersClose}
        onRandom={onFiltersRandom}
        randomPending={randomPending}
        discovery={discovery}
        entryLookup={entryLookup}
        detail={detail}
      />

      {views.stats && (
        <StatsModal
          lists={lists}
          userId={userId}
          scoreFormat={scoreFormat}
          onClose={onStatsClose}
          detail={detail}
        />
      )}

      {views.browse && (
        <BrowseAnimeModal entries={entryLookup} onClose={onBrowseClose} detail={detail} />
      )}

      {views.prefetch && <PrefetchRelationModal animeIds={animeIds} onClose={onPrefetchClose} />}
    </>
  );
}

export default AniListExploreModals;
