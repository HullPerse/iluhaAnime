import { useTorrentActions } from "@/hooks/torrent/route/actions.hook";
import { useTorrentRoute } from "@/hooks/torrent/route/root.hook";

import { TorrentDialogs } from "@/routes/components/torrent/route/dialogs.torrent";
import { TorrentList } from "@/routes/components/torrent/route/list.torrent";
import { TorrentOverview } from "@/routes/components/torrent/route/overview.torrent";

function TorrentRoute() {
  const route = useTorrentRoute();
  const actions = useTorrentActions(route);

  return (
    <div
      data-scroll-root
      className="scroll-edge-fade flex h-full w-full scrollbar-gutter-stable flex-col gap-1 overflow-y-auto"
    >
      <TorrentOverview route={route} actions={actions} />
      <TorrentList route={route} actions={actions} />
      <TorrentDialogs route={route} actions={actions} />
    </div>
  );
}

export default TorrentRoute;
