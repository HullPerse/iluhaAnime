import { useTorrentBase } from "@/hooks/torrent/route/base.hook";
import { useTorrentExtras } from "@/hooks/torrent/route/extras.hook";
import { useTorrentView } from "@/hooks/torrent/route/view.hook";

export function useTorrentRoute() {
  const base = useTorrentBase();
  const view = useTorrentView({ base });
  const extras = useTorrentExtras({ base, view });

  return { ...base, ...view, ...extras };
}
