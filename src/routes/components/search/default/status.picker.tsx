import { DuplicateNotice } from "@/routes/components/search/default/duplicate.notice.picker";
import type { PickerTorrent, TorrentInfo } from "@/types/torrent/torrent";

function PickerStatus({
  torrent,
  loading,
  duplicate,
}: {
  torrent: PickerTorrent | null;
  loading: boolean;
  duplicate: TorrentInfo | null;
}) {
  return (
    <>
      {torrent?.seeders != null && !loading && (
        <div className="windows95-text flex items-center gap-1 px-1 text-xs">
          <span className="text-success font-bold">S:{torrent.seeders}</span>
        </div>
      )}
      <DuplicateNotice duplicate={duplicate} />
    </>
  );
}

export default PickerStatus;
