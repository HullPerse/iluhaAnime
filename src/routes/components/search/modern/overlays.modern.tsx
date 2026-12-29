import type { SearchQueryController } from "@/types/search/search";

import SearchFiltersModal from "@/routes/components/search/filters.modal";
import SearchSessionModals from "@/routes/components/search/sessions.search";
import TorrentDetailsModal from "@/routes/components/search/default/details/modal.details";

function SearchInputOverlays({ controller }: { controller: SearchQueryController }) {
  return (
    <>
      {controller.showFilters && (
        <SearchFiltersModal
          open={controller.showFilters}
          filters={controller.filters}
          onApply={controller.setFilters}
          onReset={controller.resetFilters}
          onClose={() => controller.setShowFilters(false)}
          sort={controller.sortBy}
          direction={controller.sortDirection}
          onSortChange={controller.setSortBy}
          onDirectionChange={controller.toggleSortDirection}
        />
      )}

      <SearchSessionModals
        showLogin={controller.showLogin}
        showEraiLogin={controller.showEraiLogin}
        showApiModal={controller.showApiModal}
        setShowLogin={controller.setShowLogin}
        setShowEraiLogin={controller.setShowEraiLogin}
        setShowApiModal={controller.setShowApiModal}
        onAuthenticated={controller.onAuthenticated}
      />
      {controller.selectedTorrent && (
        <TorrentDetailsModal
          item={controller.selectedTorrent.item}
          source={controller.selectedTorrent.source}
          magnets={controller.magnets}
          loadingMagnet={controller.loadingMagnet}
          onClose={() => controller.setSelectedTorrent(null)}
          onCopyMagnet={controller.copyMagnetFor}
          onOpenMagnet={controller.openMagnetFor}
          onDownload={async (item) => {
            controller.setSelectedTorrent(null);
            await controller.downloadMagnetFor(item);
          }}
        />
      )}
    </>
  );
}

export default SearchInputOverlays;
