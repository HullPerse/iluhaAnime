import { queueBlocks, queueFileName, queuePositions } from "@/lib/torrent/torrent.queue.utils";
import type { FileAnnounceOptions, FolderAnnounceOptions } from "@/types/torrent/queue/modal";

export function announceFile({
  next,
  index,
  byIndex,
  included,
  setAnnouncement,
  t,
}: FileAnnounceOptions) {
  const file = byIndex.get(index);

  if (!file) return;
  const nextPositions = queuePositions(next, included, byIndex);
  setAnnouncement(
    t("torrent.queue.moved", {
      name: queueFileName(file.name),
      position: nextPositions.get(index) ?? "-",
      total: nextPositions.size,
    }),
  );
}

export function announceFolder({
  next,
  dir,
  byIndex,
  included,
  setAnnouncement,
  t,
}: FolderAnnounceOptions) {
  const nextBlocks = queueBlocks(next, byIndex);
  const nextPositions = queuePositions(next, included, byIndex);
  const block = nextBlocks.find((entry) => entry.dir === dir);
  setAnnouncement(
    t("torrent.queue.moved.folder", {
      name: dir || t("torrent.queue.folder.root"),
      position: (block && nextPositions.get(block.first)) ?? "-",
      total: nextPositions.size,
    }),
  );
}
