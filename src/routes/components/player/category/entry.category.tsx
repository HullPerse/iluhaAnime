import { memo } from "react";

import { useAppQuery } from "@/hooks/app.query.hook";
import { useTorrentInAppPlayer } from "@/hooks/player/in.app.player.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { FileEntryListSchema } from "@/schemas/file.index.schema";
import type { VideoFileEntry } from "@/types/core/fs";
import type { TorrentInfo, TorrentFileInfo } from "@/types/torrent/torrent";

import TorrentFilesSection from "@/routes/components/torrent/file.torrent";
import { TorrentPendingState } from "@/routes/components/torrent/sections/pending.sections";

function TorrCatEntryView({
  tor,
  torrentFilesMap,
}: {
  tor: TorrentInfo;
  torrentFilesMap: Record<number, TorrentFileInfo[] | undefined>;
}) {
  const { data = [], refetch } = useAppQuery("slow", {
    queryKey: queryKeys.extraFiles(tor.save_dir),
    queryFn: () =>
      invokeValidated<VideoFileEntry[]>("scan_extra_files", FileEntryListSchema, {
        path: tor.save_dir,
      }).then((result) => result.map((f) => ({ name: f.name, size: f.size, fullPath: f.path }))),
    enabled: !!tor.save_dir,
  });

  const files = (torrentFilesMap[tor.id] || []).filter((f) => f.completed);
  const openInAppPlayer = useTorrentInAppPlayer(
    files,
    tor.save_dir,
    data.map((entry) => entry.fullPath),
    { id: tor.id, infoHash: tor.info_hash },
  );

  if (torrentFilesMap[tor.id] === undefined && data.length === 0) return null;

  if (files.length === 0 && data.length === 0) return <TorrentPendingState item={tor} />;

  const handleUpscaleDone = () => refetch();

  return (
    <TorrentFilesSection
      id={tor.id}
      infoHash={tor.info_hash}
      files={files}
      type="player"
      path={tor.save_dir}
      extraFiles={data}
      onUpscaleDone={handleUpscaleDone}
      onOpenInApp={openInAppPlayer}
    />
  );
}

export const TorrentCategoryEntry = memo(
  TorrCatEntryView,
  (prev, next) =>
    prev.tor === next.tor &&
    prev.torrentFilesMap[prev.tor.id] === next.torrentFilesMap[next.tor.id],
);
