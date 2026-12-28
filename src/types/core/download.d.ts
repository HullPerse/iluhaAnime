import type { Cell } from "@/types/core/signal";
import type { TorrentStore } from "@/types/torrent/torrent";

export type TorrentData = Omit<TorrentStore, TorrentActionKeys>;

type TorrentAtoms = { [K in keyof TorrentData]: Cell<TorrentData[K]> };

export type TorrentSignalStore = Pick<TorrentStore, TorrentActionKeys> & {
  atoms: TorrentAtoms;
};

type TorrentActionKeys =
  | "cancelDownload"
  | "confirmDownload"
  | "getTorrentLimits"
  | "queueTorrentFiles"
  | "prepareNextInQueue"
  | "prepareTorrentDownload"
  | "prepareTorrentDownloadFromFile"
  | "prepareTorrentDownloadFromBytes"
  | "setSpeedLimits"
  | "setTorrentLimits";
