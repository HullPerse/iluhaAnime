export interface TorrentPlaylistSource {
  name: string;
  fullPath?: string;
  completed: boolean;
  exists: boolean;
}

export interface VideoCardInfo {
  path: string;
  duration: number;
  size: number;
}
