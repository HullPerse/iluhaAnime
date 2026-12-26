import { describe, expect, it } from "vite-plus/test";
import {
  OpenRequestSchema,
  PlaybackEventSchema,
  PlaybackSnapshotSchema,
} from "@/schemas/player.schema";

describe("player event boundaries", () => {
  it("rejects malformed nested open requests and unknown event kinds", () => {
    expect(
      OpenRequestSchema.safeParse({ files: [], stream: { mediaUrl: "https://example.com" } })
        .success
    ).toBe(false);
    expect(OpenRequestSchema.safeParse({ files: ["a.mkv"], resume: "bad" }).success).toBe(false);
    expect(
      OpenRequestSchema.safeParse({ files: ["a.mkv"], watch: { kind: "folder", root: 1 } }).success
    ).toBe(false);
    expect(PlaybackEventSchema.safeParse({ kind: "run" }).success).toBe(false);
    expect(PlaybackEventSchema.safeParse({ kind: "end-file", reason: "stop" }).success).toBe(true);
  });

  it("keeps the quality bitrate and audio language of a pending stream", () => {
    const parsed = OpenRequestSchema.safeParse({
      files: [],
      stream: {
        sourceId: "kickassanime",
        sourceName: "KickAssAnime",
        mediaId: "1",
        mediaTitle: "Frieren",
        episodeId: "kickassanime:1|1",
        episodeNumber: 1,
        episodeTitle: "The Journey's End",
        watchKey: "stream:kickassanime:1:1",
        headers: {},
        quality: "1080p",
        variantId: "KickAssAnime:ja-JP:f897b3",
        mediaUrl: "https://cdn/master.m3u8",
        sources: [
          {
            url: "https://cdn/master.m3u8",
            type: "m3u8",
            quality: "1080p",
            label: "1080p",
            hlsBitrate: 7_195_969,
          },
        ],
        audioLanguage: "jpn",
        hlsBitrate: 7_195_969,
      },
    });

    expect(parsed.success).toBe(true);

    if (!parsed.success) return;

    expect(parsed.data.stream?.audioLanguage).toBe("jpn");
    expect(parsed.data.stream?.hlsBitrate).toBe(7_195_969);
    expect(parsed.data.stream?.sources[0]?.hlsBitrate).toBe(7_195_969);
  });

  it("requires a complete finite snapshot before it can reach the store", () => {
    const snapshot = {
      timePos: 3,
      duration: 10,
      pause: false,
      eofReached: false,
      speed: 1,
      volume: 50,
      muted: false,
      playlistIndex: 0,
      playlistCount: 1,
      path: "a.mkv",
    };
    expect(PlaybackSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(PlaybackSnapshotSchema.safeParse({ ...snapshot, timePos: Number.NaN }).success).toBe(
      false
    );
    expect(PlaybackSnapshotSchema.safeParse({ ...snapshot, duration: Infinity }).success).toBe(
      false
    );
    expect(PlaybackSnapshotSchema.safeParse({ path: "a.mkv" }).success).toBe(false);
  });
});
