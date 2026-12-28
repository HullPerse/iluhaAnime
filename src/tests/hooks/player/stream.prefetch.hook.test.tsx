import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { useStreamPrefetch } from "@/hooks/player/stream.prefetch.hook";
import { resolveNextStream } from "@/lib/player/player.stream.utils";
import {
  patchPlayerSettings,
  playbackAtoms,
  playerAtoms,
  streamSession,
} from "@/store/player.store";
import type { StreamOpen } from "@/types/player/video.player";

const streamApiMock = vi.hoisted(() => ({
  episodes: vi.fn(),
  players: vi.fn(),
  streamSources: vi.fn(),
}));

vi.mock("@/api/stream.api", () => ({
  streamApi: streamApiMock,
}));

let sequence = 0;
let session: StreamOpen;
beforeEach(() => {
  vi.clearAllMocks();
  sequence += 1;
  session = {
    sourceId: "animelib",
    sourceName: "AnimeLib",
    mediaId: `prefetch-${sequence}`,
    mediaTitle: "Fixture",
    episodeId: `current-${sequence}`,
    episodeNumber: 1,
    episodeTitle: "First",
    watchKey: `watch-${sequence}`,
    headers: {},
    quality: "1080p",
    variantId: "Animelib:9",
    sources: [],
    mediaUrl: `https://fixture/${sequence}.m3u8`,
  };
  streamSession.set(session);
  playbackAtoms.path.set(session.mediaUrl);
  playbackAtoms.duration.set(100);
  playbackAtoms.timePos.set(10);
  playbackAtoms.paused.set(false);
  playerAtoms.eofMode.set("next");
  patchPlayerSettings({ prefetchNextStream: true });
  streamApiMock.episodes.mockResolvedValue([{ id: `next-${sequence}`, number: 2 }]);
  streamApiMock.streamSources.mockResolvedValue([
    {
      url: "https://fixture/next.m3u8",
      type: "hls",
      quality: "1080",
      label: "1080p",
      variantId: "Animelib:9",
      headers: {},
      subtitles: [],
      audioTracks: [],
    },
  ]);
});
afterEach(() => {
  cleanup();
  streamSession.set(null);
  patchPlayerSettings({ prefetchNextStream: false });
});

it("resolves near EOF once and foreground Next reuses the actual shared cache", async () => {
  renderHook(() => useStreamPrefetch(session, true, false));
  expect(streamApiMock.episodes).not.toHaveBeenCalled();
  act(() => playbackAtoms.timePos.set(75));
  await waitFor(() => expect(streamApiMock.streamSources).toHaveBeenCalledTimes(1));
  const next = await resolveNextStream(session);
  expect(next?.mediaUrl).toBe("https://fixture/next.m3u8");
  expect(next?.variantId).toBe(session.variantId);
  expect(streamApiMock.episodes).toHaveBeenCalledTimes(1);
  expect(streamApiMock.streamSources).toHaveBeenCalledTimes(1);
  expect(streamSession.get()).toBe(session);
  act(() => playbackAtoms.timePos.set(85));
  expect(streamApiMock.streamSources).toHaveBeenCalledTimes(1);
});

it.each(["disabled", "local", "last", "paused"])(
  "does not resolve for %s playback",
  (condition) => {
    if (condition === "disabled") patchPlayerSettings({ prefetchNextStream: false });

    if (condition === "paused") playbackAtoms.paused.set(true);
    playbackAtoms.timePos.set(90);
    renderHook(() =>
      useStreamPrefetch(condition === "local" ? null : session, condition !== "last", false),
    );
    expect(streamApiMock.episodes).not.toHaveBeenCalled();
  },
);

it("does not start fallback requests after unmount while a native request completes", async () => {
  let finish!: (sources: []) => void;
  streamApiMock.streamSources.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  playbackAtoms.timePos.set(90);
  const { unmount } = renderHook(() => useStreamPrefetch(session, true, false));
  await waitFor(() => expect(streamApiMock.streamSources).toHaveBeenCalledTimes(1));
  unmount();
  await act(async () => {
    finish([]);
  });
  expect(streamApiMock.players).not.toHaveBeenCalled();
  expect(streamSession.get()).toBe(session);
});
