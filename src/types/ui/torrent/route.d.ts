import type { useTorrentActions } from "@/hooks/torrent/route/actions.hook";
import type { useTorrentRoute } from "@/hooks/torrent/route/root.hook";

type TorrentRouteState = ReturnType<typeof useTorrentRoute>;
export type TorrentActions = ReturnType<typeof useTorrentActions>;

export interface TorrentRenderProps {
  route: TorrentRouteState;
  actions: TorrentActions;
}
