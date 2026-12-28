import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { usePlayerStream, useStreamNext } from "@/hooks/player/stream.hook";
import { loadWatch, openStream } from "@/lib/player/playback.utils";
import { patchPlayerSettings, setPlaybackPaused, streamSession } from "@/store/player.store";
import type { StreamingEpisode, StreamVariant } from "@/types/player/stream";
import type { TransitionIntent } from "@/types/player/transition";
import type { StreamOpen, StreamSource } from "@/types/player/video.player";

const cache = vi.hoisted(() => ({
  loadEpisodes: vi.fn(async (): Promise<StreamingEpisode[]> => []),
  loadPlayers: vi.fn(async (): Promise<StreamVariant[]> => []),
  loadSources: vi.fn(async (): Promise<StreamSource[]> => []),
  prefetchNativeSources: vi.fn(async () => undefined),
}));

const streamApiMock = vi.hoisted(() => ({
  prefsGet: vi.fn(async () => null),
  prefsSave: vi.fn(async () => undefined),
}));

vi.mock("@/lib/core/player/session.cache.utils", () => cache);
vi.mock("@/api/stream.api", () => ({
  streamApi: streamApiMock,
}));
vi.mock("@/lib/player/playback.utils", () => ({
  openStream: vi.fn(async () => undefined),
  loadWatch: vi.fn(async () => null),
}));

const KODIK: StreamVariant = {
  id: "9",
  name: "Mirror",
  language: "Озвучка",
  separateStream: true,
  player: "Kodik",
  sourceUrl: "",
};

const NATIVE: StreamVariant = {
  id: "9",
  name: "Studio",
  language: "Озвучка",
  separateStream: true,
  player: "Animelib",
  sourceUrl: "",
};

const session = (variants?: StreamVariant[]): StreamOpen => {
  return {
    sourceId: "animelib",
    sourceName: "AnimeLib",
    mediaId: "1",
    mediaTitle: "Frieren",
    episodeId: "10",
    episodeNumber: 1,
    episodeTitle: "The journey",
    watchKey: "stream:animelib:1:10",
    headers: {},
    quality: "1080p",
    variantId: "Animelib:9",
    sources: [{ url: "https://cdn/1080.mp4", type: "mp4", quality: "1080", label: "1080p" }],
    variants,
    mediaUrl: "https://cdn/1080.mp4",
  };
};

const EPISODES: StreamingEpisode[] = [
  { id: "10", number: 1, title: "The journey" },
  { id: "11", number: 2, title: "Magic" },
  { id: "12", number: 3 },
];

beforeEach(() => {
  patchPlayerSettings({ pauseNextEpisode: true });
  cache.loadPlayers.mockClear();
  cache.loadSources.mockClear();
  cache.prefetchNativeSources.mockClear();
  cache.loadEpisodes.mockResolvedValue([]);
  vi.mocked(openStream).mockClear();
  vi.mocked(loadWatch).mockReset().mockResolvedValue(null);
  streamApiMock.prefsSave.mockClear();
});

afterEach(() => {
  cleanup();
  streamSession.set(null);
});

describe("usePlayerStream", () => {
  it("does not open an obsolete voice-over after another episode was selected", async () => {
    let finish!: (value: StreamSource[]) => void;
    cache.loadSources.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    streamSession.set(session());
    const { result } = renderHook(() => usePlayerStream());
    const pending = result.current.switchVariant(KODIK);
    const newer = { ...session(), episodeId: "99", mediaUrl: "https://cdn/new.mp4" };
    streamSession.set(newer);
    finish([
      {
        variantId: "Kodik:9",
        url: "https://cdn/old.mp4",
        type: "mp4",
        quality: "720",
        label: "720p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    await pending;
    expect(openStream).not.toHaveBeenCalled();
    expect(streamSession.get()).toEqual(newer);
  });

  it("does not open a resolved voice-over after its owner unmounts", async () => {
    let finish!: (value: StreamSource[]) => void;
    cache.loadSources.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    streamSession.set(session());
    const { result, unmount } = renderHook(() => usePlayerStream());
    const pending = result.current.switchVariant(KODIK);
    unmount();
    finish([
      {
        variantId: "Kodik:9",
        url: "https://cdn/old.mp4",
        type: "mp4",
        quality: "720",
        label: "720p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    await pending;
    expect(openStream).not.toHaveBeenCalled();
  });

  it("uses the rows carried by the open request instead of fetching them again", async () => {
    streamSession.set(session([KODIK, NATIVE]));

    const { result } = renderHook(() => usePlayerStream());

    await waitFor(() => expect(result.current.variants).toHaveLength(1));
    expect(result.current.variants[0]).toEqual(NATIVE);
    expect(result.current.variantsLoading).toBe(false);
    expect(cache.loadPlayers).not.toHaveBeenCalled();
    expect(cache.prefetchNativeSources).not.toHaveBeenCalled();
    expect(cache.loadSources).not.toHaveBeenCalled();
  });

  it("fetches the rows when the request carries none", async () => {
    cache.loadPlayers.mockResolvedValue([KODIK]);
    streamSession.set(session());

    const { result } = renderHook(() => usePlayerStream());

    await waitFor(() => expect(result.current.variants).toEqual([KODIK]));
    expect(cache.loadPlayers).toHaveBeenCalledWith("10", "animelib");
  });

  logicPart2();
});

describe("useStreamNext", () => {
  it("reports a failed next episode and retries that episode instead of reopening the old one", async () => {
    cache.loadEpisodes.mockResolvedValue(EPISODES);
    cache.loadSources.mockResolvedValue([]);
    cache.loadPlayers.mockResolvedValue([]);
    streamSession.set(session());
    const onFailure = vi.fn();
    const onLoading = vi.fn();
    const { result } = renderHook(() => useStreamNext({ onFailure, onLoading }));
    await act(async () => {
      await result.current.goNext("manual");
    });
    expect(onFailure).toHaveBeenCalledOnce();
    expect(result.current.failed).toBe(true);
    expect(streamSession.get()?.episodeId).toBe("10");
    expect(openStream).not.toHaveBeenCalled();
    cache.loadSources.mockResolvedValue([
      {
        variantId: "Animelib:9",
        url: "https://cdn/recovered.mp4",
        type: "mp4",
        quality: "1080",
        label: "1080p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.failed).toBe(false);
    expect(onLoading).toHaveBeenCalledTimes(2);
    expect(streamSession.get()?.episodeId).toBe("11");
  });

  it("opens an automatic next episode paused and defers playback to the restore step", async () => {
    patchPlayerSettings({ pauseNextEpisode: false });
    cache.loadEpisodes.mockResolvedValue(EPISODES);
    cache.loadSources.mockResolvedValue([
      {
        variantId: "Animelib:9",
        url: "https://cdn/next.mp4",
        type: "mp4",
        quality: "1080",
        label: "1080p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    streamSession.set(session());
    const transitionRef: { current: TransitionIntent | null } = { current: null };
    const { result } = renderHook(() => useStreamNext({ transitionRef }));
    await act(async () => {
      await result.current.goNext("eof");
    });
    expect(openStream).toHaveBeenCalledWith(
      expect.objectContaining({ paused: true, episodeId: "11" }),
    );
    expect(transitionRef.current).toEqual({ paused: false });
  });

  it("keeps playing after a manual skip started during playback", async () => {
    patchPlayerSettings({ pauseNextEpisode: true });
    setPlaybackPaused(false);
    cache.loadEpisodes.mockResolvedValue(EPISODES);
    cache.loadSources.mockResolvedValue([
      {
        variantId: "Animelib:9",
        url: "https://cdn/next.mp4",
        type: "mp4",
        quality: "1080",
        label: "1080p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    streamSession.set(session());
    const transitionRef: { current: TransitionIntent | null } = { current: null };
    const { result } = renderHook(() => useStreamNext({ transitionRef }));
    await act(async () => {
      await result.current.goNext("manual");
    });
    expect(openStream).toHaveBeenCalledWith(
      expect.objectContaining({ paused: true, episodeId: "11" }),
    );
    expect(transitionRef.current).toEqual({ paused: false });
  });

  logicPart1();
});

function logicPart1() {
  it("keeps a manual skip paused when the player was paused", async () => {
    patchPlayerSettings({ pauseNextEpisode: false });
    setPlaybackPaused(true);
    cache.loadEpisodes.mockResolvedValue(EPISODES);
    cache.loadSources.mockResolvedValue([
      {
        variantId: "Animelib:9",
        url: "https://cdn/next.mp4",
        type: "mp4",
        quality: "1080",
        label: "1080p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    streamSession.set(session());
    const transitionRef: { current: TransitionIntent | null } = { current: null };
    const { result } = renderHook(() => useStreamNext({ transitionRef }));
    await act(async () => {
      await result.current.goNext("manual");
    });
    expect(transitionRef.current).toEqual({ paused: true });
  });

  it("drops the transition intent when the next episode fails to open", async () => {
    patchPlayerSettings({ pauseNextEpisode: false });
    cache.loadEpisodes.mockResolvedValue(EPISODES);
    cache.loadSources.mockResolvedValue([
      {
        variantId: "Animelib:9",
        url: "https://cdn/next.mp4",
        type: "mp4",
        quality: "1080",
        label: "1080p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    vi.mocked(openStream).mockRejectedValueOnce(new Error("open failed"));
    streamSession.set(session());
    const transitionRef: { current: TransitionIntent | null } = { current: null };
    const { result } = renderHook(() => useStreamNext({ transitionRef }));
    await act(async () => {
      await result.current.goNext("eof");
    });
    expect(transitionRef.current).toBeNull();
  });

  it("loads the season and reports whether a later episode exists", async () => {
    cache.loadEpisodes.mockResolvedValue(EPISODES);
    streamSession.set({ ...session(), episodeNumber: 3, episodeId: "12" });

    const { result } = renderHook(() => useStreamNext());

    await waitFor(() => expect(result.current.episodes).toHaveLength(3));
    expect(result.current.hasNext).toBe(false);
  });

  it.each([
    { saved: null, target: 0 },
    { saved: { position: 240, duration: 1200, updatedAt: 1 }, target: 240 },
    { saved: { position: 1195, duration: 1200, updatedAt: 1 }, target: 0 },
  ])(
    "opens a chosen episode at $target seconds with the same voice-over and quality",
    async ({ saved, target }) => {
      cache.loadEpisodes.mockResolvedValue(EPISODES);
      cache.loadSources.mockResolvedValue([
        {
          variantId: "Animelib:9",
          url: "https://cdn/1080.mp4",
          type: "mp4",
          quality: "1080",
          label: "1080p",
          headers: {},
          subtitles: [],
          audioTracks: [],
        },
      ]);
      streamSession.set(session());
      vi.mocked(loadWatch).mockResolvedValueOnce(saved);

      const { result } = renderHook(() => useStreamNext());
      await waitFor(() => expect(result.current.episodes).toHaveLength(3));

      await result.current.goTo(EPISODES[2]);

      expect(openStream).toHaveBeenCalledTimes(1);
      expect(openStream).toHaveBeenCalledWith(expect.objectContaining({ paused: true }));
      expect(streamSession.get()?.episodeId).toBe("12");
      expect(streamSession.get()?.episodeNumber).toBe(3);
      expect(streamSession.get()?.watchKey).toBe("stream:animelib:1:12");
      expect(streamSession.get()?.resume).toBe(target);
      expect(loadWatch).toHaveBeenCalledWith("stream:animelib:1:12");
      expect(streamSession.get()?.mediaUrl).toBe("https://cdn/1080.mp4");
    },
  );
}

function logicPart2() {
  it("opens the chosen KickAssAnime voice with its audio language and bitrate", async () => {
    const dub: StreamVariant = {
      id: "en-US:aa83b7",
      name: "Dub · KickAssAnime",
      language: "Dub",
      separateStream: true,
      player: "KickAssAnime",
      sourceUrl: "",
    };
    streamSession.set({
      ...session(),
      sourceId: "kickassanime",
      variantId: "KickAssAnime:ja-JP:slug",
      audioLanguage: "jpn",
      hlsBitrate: 111,
      sources: [{ url: "https://cdn/master.m3u8", type: "m3u8", quality: "1080p", label: "1080p" }],
    });
    cache.loadSources.mockResolvedValue([
      {
        variantId: "KickAssAnime:en-US:aa83b7",
        url: "https://cdn/master.m3u8",
        type: "m3u8",
        quality: "1080p",
        label: "1080p",
        headers: {},
        subtitles: [],
        audioTracks: [{ id: "VidStreaming:audio:1", language: "eng", default: true }],
        hlsBitrate: 222,
      },
    ]);
    const { result } = renderHook(() => usePlayerStream());

    await act(async () => {
      expect(await result.current.switchVariant(dub)).toBe(true);
    });

    expect(openStream).toHaveBeenCalledWith(
      expect.objectContaining({
        variantId: "KickAssAnime:en-US:aa83b7",
        audioLanguage: "eng",
        hlsBitrate: 222,
      }),
    );
    await waitFor(() =>
      expect(streamApiMock.prefsSave).toHaveBeenCalledWith(
        expect.objectContaining({ audioLang: "eng" }),
        expect.arrayContaining(["audioLang"]),
      ),
    );
  });

  it("keeps the voice-over when a subtitle release is picked", async () => {
    const subtitle: StreamVariant = {
      id: "32713",
      name: "Crunchyroll.Subtitles",
      language: "Субтитры",
      separateStream: true,
      player: "Animelib",
      sourceUrl: "",
    };
    streamSession.set(session([NATIVE]));
    cache.loadSources.mockResolvedValue([
      {
        variantId: "Animelib:32713",
        url: "https://cdn/sub.mp4",
        type: "mp4",
        quality: "1080",
        label: "1080p",
        headers: {},
        subtitles: [],
        audioTracks: [],
      },
    ]);
    const { result } = renderHook(() => usePlayerStream());

    await act(async () => {
      expect(await result.current.switchVariant(subtitle)).toBe(true);
    });

    expect(streamSession.get()?.variantId).toBe("Animelib:32713");
    await waitFor(() =>
      expect(streamApiMock.prefsSave).toHaveBeenCalledWith(
        expect.objectContaining({
          subVariantId: "Animelib:32713",
          activeKind: "sub",
        }),
        expect.arrayContaining(["subVariantId", "activeKind"]),
      ),
    );
    expect(streamApiMock.prefsSave).toHaveBeenCalledWith(
      expect.not.objectContaining({ variantId: "Animelib:32713" }),
      expect.not.arrayContaining(["variantId"]),
    );
  });
}
