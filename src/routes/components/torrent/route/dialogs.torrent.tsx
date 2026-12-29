import { ConfirmDialog } from "@/components/shared/confirm.component";
import Pagination from "@/components/shared/pagination.component";
import { prepTorrDownload, queueTorrentFiles } from "@/store/download.store";
import type { TorrentRenderProps } from "@/types/ui/torrent/route";

import { BulkLimitsModal } from "@/routes/components/torrent/bulk/limits.bulk";
import { BulkTrackerModal } from "@/routes/components/torrent/bulk/trackers.bulk";
import CreateTorrentModal from "@/routes/components/torrent/create.torrent";
import AddTorrentModal from "@/routes/components/torrent/magnet.torrent";
import { DeleteTorrentDialog } from "@/routes/components/torrent/sections/delete.sections";

const handleAddMagnet: (magnet: string) => Promise<void> = (magnet) => prepTorrDownload(magnet);
const handleAddFiles: (paths: string[]) => void = (paths) => queueTorrentFiles(paths);

export function TorrentDialogs({ route, actions }: TorrentRenderProps) {
  return (
    <>
      {route.total > 0 && (
        <Pagination
          total={route.total}
          page={route.page}
          lastPage={route.lastPage}
          from={route.from}
          to={route.to}
          onPageChange={route.handlePage}
          statusText={route.t("torrent.summary.total", { count: route.total })}
        />
      )}
      {route.removeTargets && route.removeTargets.length > 0 && (
        <DeleteTorrentDialog
          open
          message={route.t("torrent.delete.message.many")}
          onWithFiles={actions.handleConfirmRemove}
          onKeepFiles={actions.handleKeepFiles}
          onClose={route.closeRemove}
        />
      )}
      <BulkTrackerModal
        open={route.trackersOpen}
        busy={route.bulkBusy}
        onClose={route.closeTrackers}
        onApply={route.applyTrackers}
      />
      <BulkLimitsModal
        open={route.limitsOpen}
        busy={route.bulkBusy}
        onClose={route.closeLimits}
        onApply={route.applyLimits}
      />
      {route.recreateTargets.length > 0 && (
        <ConfirmDialog
          open
          title={route.t("torrent.recreate.title")}
          message={route.t("torrent.bulk.recreate.message", {
            count: route.recreateTargets.length,
          })}
          confirmLabel={route.t("torrent.recreate.confirm")}
          variant="destructive"
          onConfirm={actions.handleConfirm}
          onCancel={actions.handleCancel}
          onClose={actions.handleClose}
        />
      )}
      {route.showCreateModal && (
        <CreateTorrentModal
          open={route.showCreateModal}
          onClose={() => route.setShowCreateModal(false)}
          onCreated={actions.handleCreated}
        />
      )}
      {route.showMagnetModal && (
        <AddTorrentModal
          open={route.showMagnetModal}
          initialMagnet={route.magnetPrefill}
          onClose={() => {
            route.setShowMagnetModal(false);
            route.setMagnetPrefill(null);
          }}
          onAddMagnet={handleAddMagnet}
          onAddFiles={handleAddFiles}
        />
      )}
    </>
  );
}
