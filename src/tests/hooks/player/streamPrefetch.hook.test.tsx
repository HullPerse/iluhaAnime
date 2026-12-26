import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { useStreamPrefetch } from "@/hooks/player/streamPrefetch.hook";
import { resolveNextStream } from "@/lib/player/playerStream.utils";
import { streamApi } from "@/api/stream.api";
import {
  patchPlayerSettings,
  playbackAtoms,
  playerAtoms,
  streamSession,
} from "@/store/player.store";
import type { StreamOpen } from "@/types/player/videoPlayer";

vi.mock("@/api/stream.api", () => ({
  streamApi: {
    episodes: vi.fn(),
    players: vi.fn(),
    streamSources: vi.fn(),
  },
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
  vi.mocked(streamApi.episodes).mockResolvedValue([{ id: `next-${sequence}`, number: 2 }]);
  vi.mocked(streamApi.streamSources).mockResolvedValue([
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
  expect(streamApi.episodes).not.toHaveBeenCalled();
  act(() => playbackAtoms.timePos.set(75));
  await waitFor(() => expect(streamApi.streamSources).toHaveBeenCalledTimes(1));
  const next = await resolveNextStream(session);
  expect(next?.mediaUrl).toBe("https://fixture/next.m3u8");
  expect(next?.variantId).toBe(session.variantId);
  expect(streamApi.episodes).toHaveBeenCalledTimes(1);
  expect(streamApi.streamSources).toHaveBeenCalledTimes(1);
  expect(streamSession.get()).toBe(session);
  act(() => playbackAtoms.timePos.set(85));
  expect(streamApi.streamSources).toHaveBeenCalledTimes(1);
});

it.each(["disabled", "local", "last", "paused"] as const)(
  "does not resolve for %s playback",
  (condition) => {
    if (condition === "disabled") patchPlayerSettings({ prefetchNextStream: false });

    if (condition === "paused") playbackAtoms.paused.set(true);
    playbackAtoms.timePos.set(90);
    renderHook(() =>
      useStreamPrefetch(condition === "local" ? null : session, condition !== "last", false)
    );
    expect(streamApi.episodes).not.toHaveBeenCalled();
  }
);

it("does not start fallback requests after unmount while a native request completes", async () => {
  let finish!: (sources: []) => void;
  vi.mocked(streamApi.streamSources).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  playbackAtoms.timePos.set(90);
  const { unmount } = renderHook(() => useStreamPrefetch(session, true, false));
  await waitFor(() => expect(streamApi.streamSources).toHaveBeenCalledTimes(1));
  unmount();
  await act(async () => {
    finish([]);
  });
  expect(streamApi.players).not.toHaveBeenCalled();
  expect(streamSession.get()).toBe(session);
});
