import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { mockConvertFileSrc, mockInvoke as invokeMock } from "@/tests/mocks";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) => invokeMock(command, args),
  convertFileSrc: mockConvertFileSrc,
}));

import { clearInflight } from "@/api/transport.api";
import { openMediaUrl, openNativeLocal, openStream } from "@/lib/player/playback.utils";
import { mediaEntries } from "@/store/media.store";

beforeEach(() => {
  invokeMock.mockReset();
  clearInflight();
  mediaEntries.set([]);
  invokeMock.mockImplementation(() => Promise.resolve(undefined));
});

describe("native player entry points", () => {
  it("uses the chosen path as the local queue anchor and forwards torrent identity", async () => {
    const queue = ["D:/episodes/01.mp4", "D:/episodes/02.mp4"];
    const torrent = { id: 7, infoHash: "fixture" };
    await openNativeLocal(queue[1], queue, torrent);

    expect(invokeMock).toHaveBeenCalledWith(
      "player_open_native_local",
      expect.objectContaining({ path: queue[1], queue, torrent }),
    );
  });

  it("forwards stored track and timing choices for files reached through the queue", async () => {
    const anchor = "D:/episodes/01.mp4";
    const next = {
      path: "D:/episodes/02.mp4",
      position: 42,
      duration: 100,
      audioTrack: 2,
      audioTrackKey: "jpn",
      subtitleTrack: "no",
      subOffset: -0.5,
      audioOffset: 0.25,
      lastPlayed: 1,
    } satisfies import("@/types/player/video.player").MediaEntry;
    mediaEntries.set([next]);

    await openNativeLocal(anchor, [anchor, next.path]);

    expect(invokeMock).toHaveBeenCalledWith(
      "player_open_native_local",
      expect.objectContaining({
        appearance: expect.objectContaining({
          legacyFiles: [
            expect.objectContaining({
              path: next.path,
              position: 42,
              subtitlesOff: true,
              audioId: 2,
              audioKey: "jpn",
              audioDelay: 0.25,
              subtitleDelay: -0.5,
            }),
          ],
        }),
      }),
    );
  });

  it("opens a user URL through the native HTTP entry point", async () => {
    const url = "https://fixture.invalid/video.mp4";
    await openMediaUrl(url);

    expect(invokeMock).toHaveBeenCalledWith(
      "player_open_native_url",
      expect.objectContaining({ url }),
    );
  });

  it.each(["mp4", "dash", "hls"])(
    "opens catalog %s through the same native entry point",
    async (type) => {
      const mediaUrl = "https://fixture.invalid/media";
      const stream = {
        sourceId: "animelib",
        sourceName: "AnimeLib",
        mediaId: "title",
        mediaTitle: "Fixture",
        episodeId: "ep",
        episodeNumber: 1,
        episodeTitle: "",
        watchKey: "stream:animelib:title:ep",
        headers: { Referer: "https://fixture.invalid/" },
        restart: true,
        quality: "720p",
        variantId: "fixture:1",
        mediaUrl,
        sources: [{ url: mediaUrl, type, quality: "720", label: "720p" }],
      };
      await openStream(stream);

      expect(invokeMock).toHaveBeenCalledWith(
        "player_open_native_catalog",
        expect.objectContaining({ stream }),
      );
    },
  );
});
