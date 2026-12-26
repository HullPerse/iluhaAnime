import { describe, expect, it } from "vite-plus/test";

import {
  AniFriendBundleSchema,
  AniListCollectionListSchema,
  AniMediaListSchema,
  AniMediaPageSchema,
  AniUserBundleSchema,
  AniUserSchema,
  FollowingPageSchema,
} from "@/schemas/anilist.schema";
import { DatabaseStatusSchema, HostStatsSchema } from "@/schemas/system.schema";
import { SearchResultListSchema } from "@/schemas/search.schema";
import { SessionConfigSchema } from "@/schemas/settings.schema";
import { TorrentDetailsSchema, TorrentInfoListSchema } from "@/schemas/torrent.schema";

const TORRENT_INFO = {
  id: 1,
  name: "episode",
  info_hash: "abc",
  total_bytes: 10,
  progress_bytes: 5,
  uploaded_bytes: 0,
  share_ratio: 0,
  download_speed: 0,
  upload_speed: 0,
  peers_connected: 0,
  progress: 0.5,
  state: "downloading",
  eta_secs: null,
  finished: false,
  error: null,
  save_dir: "D:/downloads",
  sequential_download: false,
  sequential_file: null,
  download_order: [],
  missing_files: false,
  external_changes: false,
  external_changed_files: [],
};

describe("IPC response schemas", () => {
  it("accepts a torrent list and keeps extra fields", () => {
    const parsed = TorrentInfoListSchema.safeParse([{ ...TORRENT_INFO, extra: true }]);
    expect(parsed.success).toBe(true);
    expect(parsed.success && (parsed.data[0] as Record<string, unknown> | undefined)?.extra).toBe(
      true
    );
  });

  it("rejects a torrent without an info hash", () => {
    expect(
      TorrentInfoListSchema.safeParse([{ ...TORRENT_INFO, info_hash: undefined }]).success
    ).toBe(false);
  });

  it("validates torrent details, search rows, and session config", () => {
    expect(
      TorrentDetailsSchema.safeParse({
        source: "nyaa",
        url: "https://example.test",
        title: "Episode",
        description: "",
        files: [{ name: "episode.mkv", size: "10 MB" }],
        screenshots: [],
      }).success
    ).toBe(true);
    expect(
      SearchResultListSchema.safeParse([
        {
          title: "Episode",
          magnet: "magnet:?xt=urn:btih:abc",
          torrent: "https://example.test/a.torrent",
          size: "10 MB",
          seeders: 1,
          leechers: 0,
          category: "anime",
          link: "https://example.test",
        },
      ]).success
    ).toBe(true);
    expect(
      SessionConfigSchema.safeParse({
        fastresume: true,
        ipv4Only: false,
        peerConnectTimeout: 30,
        peerReadWriteTimeout: 30,
        listenPort: 0,
        enableUpnp: true,
        dhtEnabled: true,
        disablePersistence: false,
        proxyUrl: null,
        fileOrder: "list",
      }).success
    ).toBe(true);
  });

  it("validates AniList list, media page, user, and following reads", () => {
    expect(
      AniMediaListSchema.safeParse([{ id: 1, title: "A", status: "FINISHED", genres: [] }]).success
    ).toBe(true);
    expect(
      AniListCollectionListSchema.safeParse([
        {
          name: "Watching",
          entries: [
            {
              media: { id: 1, title: "A", status: "RELEASING", genres: [] },
              list_status: "CURRENT",
              custom_lists: [],
            },
          ],
        },
      ]).success
    ).toBe(true);
    expect(AniMediaPageSchema.safeParse({ media: [], total: 0 }).success).toBe(true);
    expect(AniUserSchema.safeParse({ id: 1, name: "u" }).success).toBe(true);
    expect(FollowingPageSchema.safeParse({ users: [], has_next_page: false }).success).toBe(true);
    const favourites = { anime: [], people: { staff: [], characters: [] } };
    expect(
      AniUserBundleSchema.safeParse({ user: { id: 1, name: "u" }, lists: [], favourites }).success
    ).toBe(true);
    expect(
      AniFriendBundleSchema.safeParse({
        profile: { id: 1, name: "u", banner_image: null, about: null },
        lists: [],
        favourites: [],
      }).success
    ).toBe(true);
  });

  it("validates system reads", () => {
    expect(
      DatabaseStatusSchema.safeParse({ ok: true, version: 1, dataDir: "C:/app", error: null })
        .success
    ).toBe(true);
    expect(
      HostStatsSchema.safeParse({
        cpuUsage: 1,
        memoryUsed: 2,
        memoryTotal: 3,
        netRxBps: 4,
        netTxBps: 5,
      }).success
    ).toBe(true);
  });
});
