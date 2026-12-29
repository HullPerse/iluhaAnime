import type { useSearchDefaultView } from "@/hooks/search/default/view.hook";
import type { useSearchQuery } from "@/hooks/search/query.hook";
import TorrentDetailsModal from "@/routes/components/search/default/details/modal.details";
import SearchSessionModals from "@/routes/components/search/sessions.search";

export function SearchDefaultModals({
  query,
  view,
}: {
  query: ReturnType<typeof useSearchQuery>;
  view: ReturnType<typeof useSearchDefaultView>;
}) {
  return (
    <>
      <SearchSessionModals
        showLogin={query.showLogin}
        showEraiLogin={query.showEraiLogin}
        showApiModal={query.showApiModal}
        setShowLogin={query.setShowLogin}
        setShowEraiLogin={query.setShowEraiLogin}
        setShowApiModal={query.setShowApiModal}
        onAuthenticated={query.onAuthenticated}
      />
      {query.selectedTorrent && (
        <TorrentDetailsModal
          item={query.selectedTorrent.item}
          source={query.selectedTorrent.source}
          magnets={query.magnets}
          loadingMagnet={query.loadingMagnet}
          onClose={() => query.setSelectedTorrent(null)}
          onCopyMagnet={view.handleCopyMagnetFor}
          onOpenMagnet={view.handleOpenMagnetFor}
          onDownload={view.handleDownload}
        />
      )}
    </>
  );
}
