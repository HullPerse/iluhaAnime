import { describe, expect, it } from "vite-plus/test";

import type { TorrLifecycleFilter, TorrentSort } from "@/config/search/torrent.search.config";
import { buildTorrentOrder, cachedTorrentOrder, torrentOrderKey } from "@/lib/torrent/view.utils";
import type { TorrentInfo } from "@/types/torrent/torrent";

function torrent(id: number, overrides: Partial<TorrentInfo> = {}): TorrentInfo {
  return {
    download_order: [],
    download_speed: 0,
    error: null,
    eta_secs: null,
    finished: false,
    id,
    info_hash: `hash-${id}`,
    missing_files: false,
    external_changes: false,
    external_changed_files: [],
    name: `Torrent ${id}`,
    peers_connected: 0,
    progress: 0,
    progress_bytes: 0,
    save_dir: "/dl",
    sequential_download: false,
    sequential_file: null,
    share_ratio: 0,
    state: "live",
    total_bytes: 1000,
    upload_speed: 0,
    uploaded_bytes: 0,
    ...overrides,
  };
}

const options: {
  lifecycleFilter: TorrLifecycleFilter;
  filterQuery: string;
  sortBy: TorrentSort;
  sortAsc: boolean;
  torrentOrder: number[];
} = {
  lifecycleFilter: "all",
  filterQuery: "",
  sortBy: "name",
  sortAsc: true,
  torrentOrder: [],
};

describe("torrent view order cache", () => {
  it("reuses order and row ids when only realtime metrics change", () => {
    const before = [torrent(2, { name: "B" }), torrent(1, { name: "A" })];
    const after = [
      torrent(2, { name: "B", download_speed: 500, progress: 0.4 }),
      torrent(1, { name: "A", download_speed: 100, progress: 0.9 }),
    ];
    const key = torrentOrderKey({ ...options, torrents: before });
    const cached = cachedTorrentOrder(key, () =>
      buildTorrentOrder({ ...options, torrents: before, key }),
    );
    const nextKey = torrentOrderKey({ ...options, torrents: after });
    const next = cachedTorrentOrder(nextKey, () =>
      buildTorrentOrder({ ...options, torrents: after, key: nextKey }),
    );

    expect(nextKey).toBe(key);
    expect(next).toBe(cached);
    expect(next.ids).toEqual([1, 2]);
  });

  it("rebuilds when the sorted metric, filter, or problems change", () => {
    const list = [torrent(1, { progress: 0.2 }), torrent(2, { progress: 0.8 })];
    const byName = torrentOrderKey({ ...options, torrents: list });
    const byProgress = torrentOrderKey({
      ...options,
      torrents: list,
      sortBy: "progress",
      sortAsc: false,
    });
    const filtered = torrentOrderKey({ ...options, torrents: list, filterQuery: "2" });
    const problemList = [torrent(1), torrent(2, { error: "disk" })];

    expect(byProgress).not.toBe(byName);
    expect(filtered).not.toBe(byName);
    expect(buildTorrentOrder({ ...options, torrents: problemList, key: "k" }).problemIds).toEqual(
      [2],
    );
  });
});
