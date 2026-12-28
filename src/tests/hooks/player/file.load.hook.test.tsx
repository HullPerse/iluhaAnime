import { mediaEntries, setMediaTrack } from "@/store/media.store";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { usePlayerFileLoad } from "@/hooks/player/file.load.hook";
import {
  DEFAULT_PLAYER_CONFIG,
  patchPlayerSettings,
  playbackAtoms,
  resetPlayback,
  setSeekTarget,
  setPlaybackSnapshot,
  streamSession,
} from "@/store/player.store";
import { patchSettings } from "@/store/settings.store";
import { mockInvoke } from "@/tests/mocks";
import type { HwdecReload } from "@/types/player/resume";
import type { TransitionIntent } from "@/types/player/transition";
import type { WatchState } from "@/types/player/video.player";

let path = "/marathon/01.mkv";
let savedWatch: WatchState | null;

beforeEach(() => {
  path = "/marathon/01.mkv";
  savedWatch = null;
  resetPlayback();
  streamSession.set(null);
  mediaEntries.set([]);
  patchPlayerSettings({ ...DEFAULT_PLAYER_CONFIG });
  patchSettings({ autoLoadSidecarTracks: false });
  mockInvoke.mockImplementation(async (command: string, args?: { name?: string }) => {
    if (command === "player_get_property" && args?.name === "path") return path;

    if (command === "player_get_property" && args?.name === "track-list") {
      return playbackAtoms.tracks.get();
    }

    if (command === "player_load_watch") return savedWatch;

    return undefined;
  });
});

const pauseWrites = () =>
  mockInvoke.mock.calls
    .filter(([command, args]) => command === "player_set_property" && args?.name === "pause")
    .map(([, args]) => args?.value);

function mount() {
  const hwdecReloadRef: { current: HwdecReload | null } = { current: null };
  const transitionRef: { current: TransitionIntent | null } = { current: null };
  const loadEpochRef = { current: 0 };
  const resumeRef: { current: number | undefined } = { current: undefined };
  const deps = {
    stream: null,
    streamRoute: { markPlaying: vi.fn(), failNow: vi.fn(), retryNow: vi.fn() },
    syncMarginsRef: { current: vi.fn() },
    resumeRef,
    initialWatchRef: { current: undefined },
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
    setFinished: vi.fn(),
    setLoadingFile: vi.fn(),
    setFailed: vi.fn(),
    setFileReady: vi.fn(),
  };

  return {
    ...renderHook(() => usePlayerFileLoad(deps)),
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
    resumeRef,
  };
}

describe("local episode transitions", () => {
  logicPart1();

  it.each([true, false])(
    "keeps first open paused and applies pauseNextEpisode=%s on the next file",
    async (paused) => {
      patchPlayerSettings({ pauseNextEpisode: paused });
      const { result } = mount();
      await act(async () => {
        await result.current.handleFileLoaded();
      });
      expect(pauseWrites().at(-1)).toBe(true);
      mockInvoke.mockClear();
      path = "/marathon/02.mkv";
      await act(async () => {
        await result.current.handleFileLoaded();
      });
      expect(pauseWrites().at(-1)).toBe(paused);
    },
  );

  it("keeps a manual switch at its own state instead of the saved preference", async () => {
    patchPlayerSettings({ pauseNextEpisode: true });
    const { result, transitionRef } = mount();
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    mockInvoke.mockClear();
    path = "/marathon/02.mkv";
    transitionRef.current = { paused: false };
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    expect(pauseWrites().at(-1)).toBe(false);
  });

  it("keeps a manual switch paused while the player was paused", async () => {
    patchPlayerSettings({ pauseNextEpisode: false });
    const { result, transitionRef } = mount();
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    mockInvoke.mockClear();
    path = "/marathon/02.mkv";
    transitionRef.current = { paused: true };
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    expect(pauseWrites().at(-1)).toBe(true);
  });

  it("keeps a repeated file paused when continuous playback is enabled", async () => {
    patchPlayerSettings({ pauseNextEpisode: false });
    const { result } = mount();
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    mockInvoke.mockClear();
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    expect(pauseWrites().at(-1)).toBe(true);
  });

  it("does not apply a stale load's final pause to the newer file", async () => {
    patchPlayerSettings({ pauseNextEpisode: true });
    const { result, transitionRef, loadEpochRef } = mount();
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    mockInvoke.mockClear();

    let release!: (value: WatchState | null) => void;
    const gate = new Promise<WatchState | null>((resolve) => {
      release = resolve;
    });
    let watchCalls = 0;
    let signalWatch!: () => void;
    const watchStarted = new Promise<void>((resolve) => {
      signalWatch = resolve;
    });

    mockInvoke.mockImplementation(async (command: string, args?: { name?: string }) => {
      if (command === "player_get_property" && args?.name === "path") return path;

      if (command === "player_get_property" && args?.name === "track-list") {
        return playbackAtoms.tracks.get();
      }

      if (command === "player_load_watch") {
        watchCalls += 1;

        if (watchCalls === 1) signalWatch();

        return watchCalls === 1 ? gate : null;
      }

      return undefined;
    });

    path = "/marathon/02.mkv";
    transitionRef.current = { paused: false, epoch: loadEpochRef.current };
    let stale: Promise<void> = Promise.resolve();

    act(() => {
      stale = result.current.handleFileLoaded();
    });
    await act(async () => {
      await watchStarted;
    });

    path = "/marathon/03.mkv";
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    release(null);
    await act(async () => {
      await stale;
    });

    expect(pauseWrites().length).toBeGreaterThan(0);
    expect(pauseWrites().every((value) => value === true)).toBe(true);
  });

  it("preserves a paused decoder reload even when continuous playback is enabled", async () => {
    patchPlayerSettings({ pauseNextEpisode: false });
    const { result, hwdecReloadRef } = mount();
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    hwdecReloadRef.current = { position: 0, paused: true };
    mockInvoke.mockClear();
    await act(async () => {
      await result.current.handleFileLoaded();
    });
    expect(pauseWrites().at(-1)).toBe(true);
  });
});

describe("local language preferences", () => {
  it("restores the saved Japanese audio using the new file even when the previous track event is stale", async () => {
    path = "/marathon/02.mkv";
    setMediaTrack(path, "audio", 2, "audio:jpn");
    playbackAtoms.tracks.set([
      { id: 1, type: "audio", lang: "jpn", selected: true },
      { id: 2, type: "audio", lang: "rus", selected: false },
    ]);
    mockInvoke.mockImplementation(async (command: string, args?: { name?: string }) => {
      if (command === "player_get_property" && args?.name === "path") return path;

      if (command === "player_get_property" && args?.name === "track-list") {
        return [
          { id: 1, type: "audio", lang: "rus", selected: true },
          { id: 2, type: "audio", lang: "jpn", selected: false },
        ];
      }

      if (command === "player_load_watch") return null;

      return undefined;
    });
    const { result } = mount();
    await act(() => result.current.handleFileLoaded());
    expect(mockInvoke).toHaveBeenCalledWith("player_apply_file_tracks", {
      audioTrack: 2,
      subtitleTrack: null,
      expectedPath: path,
    });
    expect(playbackAtoms.tracks.get().find((track) => track.selected)?.lang).toBe("jpn");
  });

  it("applies preferences to consecutive files using their current track IDs", async () => {
    patchPlayerSettings({ audioLanguage: "ja", subtitleLanguage: "ru" });
    const { result } = mount();

    for (const id of [3, 7]) {
      path = `/language/${id}.mkv`;
      playbackAtoms.tracks.set([
        { id, type: "audio", lang: "jpn" },
        { id: id + 1, type: "sub", lang: "rus" },
      ]);
      await act(async () => {
        await result.current.handleFileLoaded();
      });
      expect(mockInvoke).toHaveBeenCalledWith("player_apply_file_tracks", {
        audioTrack: id,
        subtitleTrack: id + 1,
        expectedPath: path,
      });
    }
  });
});

it("keeps saved identities and subtitles off ahead of language defaults", async () => {
  path = "/saved/languages.mkv";
  patchPlayerSettings({ audioLanguage: "ja", subtitleLanguage: "ru" });
  setMediaTrack(path, "audio", 1, "audio:eng");
  setMediaTrack(path, "sub", "no");
  playbackAtoms.tracks.set([
    { id: 4, type: "audio", lang: "eng" },
    { id: 5, type: "audio", lang: "jpn" },
    { id: 6, type: "sub", lang: "rus" },
  ]);
  const { result } = mount();
  await act(async () => {
    await result.current.handleFileLoaded();
  });
  expect(mockInvoke).toHaveBeenCalledWith("player_apply_file_tracks", {
    audioTrack: 4,
    subtitleTrack: "no",
    expectedPath: path,
  });
});
it("does not override mpv when requested languages are unavailable", async () => {
  patchPlayerSettings({ audioLanguage: "de", subtitleLanguage: "ru" });
  playbackAtoms.tracks.set([
    { id: 1, type: "audio", lang: "eng" },
    { id: 2, type: "sub" },
  ]);
  const { result } = mount();
  await act(async () => {
    await result.current.handleFileLoaded();
  });
  expect(
    mockInvoke.mock.calls.filter(([command]) => command === "player_apply_file_tracks"),
  ).toEqual([]);
});

it("applies a sidecar language only after sidecar loading completes", async () => {
  patchSettings({ autoLoadSidecarTracks: true });
  patchPlayerSettings({ subtitleLanguage: "ru" });
  playbackAtoms.tracks.set([]);
  mockInvoke.mockImplementation(async (command: string, args?: { name?: string }) => {
    if (command === "player_get_property" && args?.name === "path") return path;

    if (command === "player_get_property" && args?.name === "track-list") {
      return playbackAtoms.tracks.get();
    }

    if (command === "player_load_watch") return null;

    if (command === "scan_sidecar_tracks") {
      return [{ path: "/marathon/01.ru.srt", name: "01.ru.srt", kind: "sub" }];
    }

    if (command === "player_command") {
      playbackAtoms.tracks.set([
        {
          id: 17,
          type: "sub",
          lang: "rus",
          external: true,
          "external-filename": "/marathon/01.ru.srt",
        },
      ]);
    }

    return undefined;
  });
  const { result } = mount();
  await act(async () => {
    await result.current.handleFileLoaded();
  });
  expect(mockInvoke).toHaveBeenCalledWith("player_apply_file_tracks", {
    audioTrack: null,
    subtitleTrack: 17,
    expectedPath: path,
  });
  const calls = mockInvoke.mock.calls.map(([command]) => command);
  expect(calls.indexOf("player_command")).toBeLessThan(calls.indexOf("player_apply_file_tracks"));
});

it.each([undefined, "no", 23] satisfies readonly (number | "no" | undefined)[])(
  "offers a scanned sidecar as fallback only when no subtitle choice is saved (%s)",
  async (saved) => {
    patchSettings({ autoLoadSidecarTracks: true });

    if (saved !== undefined) setMediaTrack(path, "sub", saved);
    const fallbackSubtitlePath = "/marathon/Subs/01.srt";
    mockInvoke.mockImplementation(async (command: string, args?: { name?: string }) => {
      if (command === "player_get_property" && args?.name === "path") return path;

      if (command === "player_get_property" && args?.name === "track-list") {
        return playbackAtoms.tracks.get();
      }

      if (command === "scan_sidecar_tracks") {
        return [{ path: fallbackSubtitlePath, name: "01.srt", kind: "sub" }];
      }

      return undefined;
    });
    const { result } = mount();
    await act(() => result.current.handleFileLoaded());

    expect(mockInvoke).toHaveBeenCalledWith("player_apply_file_tracks", {
      audioTrack: null,
      subtitleTrack: saved ?? null,
      expectedPath: path,
      ...(saved === undefined && { fallbackSubtitlePath }),
    });
  },
);

function logicPart1() {
  it("preserves a paused quality switch when its network entry loads", async () => {
    path = "https://pool.anison.fm/AniSonFM(128)";
    const { result, transitionRef } = mount();
    transitionRef.current = { paused: true };
    await act(() => result.current.handleFileLoaded());
    expect(pauseWrites()).toEqual([true]);
    expect(transitionRef.current).toBeNull();
  });
  it("opens a network entry without local watch restore, sidecar scanning or resume seeks", async () => {
    path = "https://pool.anison.fm/AniSonFM(320)";
    const { result, resumeRef } = mount();
    resumeRef.current = 100;
    await act(() => result.current.handleFileLoaded());
    const commands = mockInvoke.mock.calls.map(([command]) => command);
    expect(commands).not.toContain("player_load_watch");
    expect(commands).not.toContain("player_apply_file_state");
    expect(commands).not.toContain("scan_sidecar_tracks");
    expect(commands).not.toContain("player_command");
    expect(mockInvoke).toHaveBeenCalledWith("player_set_property", { name: "speed", value: 1 });
    expect(pauseWrites()).toEqual([false]);
    expect(resumeRef.current).toBeUndefined();
  });
  it.each([
    { savedPosition: 5, target: null },
    { savedPosition: 600, target: 600 },
    { savedPosition: 1190, target: null },
    { savedPosition: 1195, target: null },
  ])(
    "exposes only the resume position requested from mpv ($savedPosition s)",
    async ({ savedPosition, target }) => {
      const { result } = mount();
      const snapshot = {
        path,
        timePos: 1195,
        duration: 1200,
        pause: true,
        eofReached: false,
        speed: 1,
        volume: 100,
        muted: false,
        playlistIndex: 0,
        playlistCount: 2,
      };
      setPlaybackSnapshot(snapshot);
      await act(() => result.current.handleFileLoaded());

      path = "/marathon/02.mkv";
      savedWatch = { position: savedPosition, duration: 1200, updatedAt: 1 };
      const next = { ...snapshot, path, timePos: 0, playlistIndex: 1 };
      setPlaybackSnapshot(next);
      await act(() => result.current.handleFileLoaded());
      setPlaybackSnapshot(next);

      const seeks = mockInvoke.mock.calls
        .filter(([command, args]) => command === "player_command" && args?.name === "seek")
        .map(([, args]) => args?.args);
      expect(seeks).toEqual(target === null ? [] : [[target, "absolute+exact"]]);
      expect(playbackAtoms.seekTarget.get() ?? playbackAtoms.timePos.get()).toBe(target ?? 0);
    },
  );

  it("expires an unconfirmed start position already passed to mpv", async () => {
    vi.useFakeTimers();

    try {
      const { result, resumeRef } = mount();
      resumeRef.current = 300;
      savedWatch = { position: 100, duration: 1200, updatedAt: 1 };
      await act(() => result.current.handleFileLoaded());

      expect(
        mockInvoke.mock.calls.some(
          ([command, args]) => command === "player_command" && args?.name === "seek",
        ),
      ).toBe(false);
      expect(playbackAtoms.seekTarget.get()).toBe(300);

      vi.advanceTimersByTime(2500);
      expect(playbackAtoms.seekTarget.get()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("discards a pending seek from the previous episode before the new snapshot arrives", async () => {
    const { result } = mount();
    await act(() => result.current.handleFileLoaded());
    setSeekTarget(1190);
    path = "/marathon/02.mkv";
    await act(() => result.current.handleFileLoaded());
    expect(playbackAtoms.seekTarget.get()).toBeNull();
  });
}
