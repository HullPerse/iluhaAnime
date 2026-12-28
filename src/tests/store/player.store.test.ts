import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_PLAYER_CONFIG,
  createPlaySigStore,
  createPlayerSigStore,
} from "@/store/player.store";
import type { PlaybackSignalStore } from "@/types/store/player";
import type { PlaybackSnapshot } from "@/types/player/video.player";

function memoryStorage(backing = new Map<string, string>()): Storage {
  return {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
    clear: () => backing.clear(),
    key: (index: number) => [...backing.keys()][index] ?? null,
    get length() {
      return backing.size;
    },
  };
}

const SNAPSHOT: PlaybackSnapshot = {
  path: "/media/ep01.mkv",
  timePos: 12.5,
  duration: 1400,
  pause: false,
  volume: 1,
  eofReached: false,
  speed: 1,
  muted: false,
  playlistIndex: 0,
  playlistCount: 3,
  fpsRender: 60,
  fpsVideo: 24,
  dropCount: 0,
  cacheDuration: 4,
  hwdecCurrent: "nvdec",
  videoWidth: 1920,
  videoHeight: 1080,
};

it("classifies live playback from mpv capabilities, not the filename or estimated duration", () => {
  const store = createPlaySigStore();
  store.setSnapshot({
    ...SNAPSHOT,
    path: "https://radio.example/live",
    duration: 123,
    network: true,
    seekable: false,
  });
  expect(store.isLive.get()).toBe(true);
  store.setSnapshot({
    ...SNAPSHOT,
    path: "https://video.example/movie.m3u8",
    network: true,
    seekable: true,
  });
  expect(store.isLive.get()).toBe(false);
  store.setSnapshot({ ...SNAPSHOT, path: "C:/local.m3u", network: false, seekable: false });
  expect(store.isLive.get()).toBe(false);
  store.setSnapshot(SNAPSHOT);
  expect(store.atoms.network.get()).toBeUndefined();
  expect(store.isLive.get()).toBe(false);
});

describe("player settings atoms", () => {
  it("defaults older pause settings and persists the opt-outs", () => {
    const backing = new Map<string, string>([
      [
        "iluha.v1.player",
        JSON.stringify({
          f: 1,
          store: "player",
          sv: 2,
          ts: 1,
          data: { settings: { brightness: 125 } },
        }),
      ],
    ]);
    const getStorage = () => memoryStorage(backing);
    const first = createPlayerSigStore({ getStorage });
    expect(first.atoms.seekMode.get()).toBe("exact");
    expect(first.atoms.settings.get().chapterOffset).toBe(0);
    expect(first.atoms.settings.get().pauseNextEpisode).toBe(true);
    expect(first.atoms.settings.get().prefetchNextStream).toBe(false);
    expect(first.atoms.settings.get().pauseOnVideoClick).toBe(true);
    expect(first.atoms.settings.get().brightness).toBe(125);
    expect(first.atoms.settings.get().audioDevice).toBe("auto");
    expect(first.atoms.settings.get().audioLanguage).toBe("");
    expect(first.atoms.settings.get().subtitleLanguage).toBe("");
    first.patchPlayerSettings({
      audioLanguage: "ja",
      subtitleLanguage: "ru",
      audioDevice: "wasapi/headphones",
      chapterOffset: -2,
    });
    first.patchPlayerSettings({
      pauseNextEpisode: false,
      pauseOnVideoClick: false,
      prefetchNextStream: true,
    });
    first.persistor.flush();
    const second = createPlayerSigStore({ getStorage });
    expect(second.atoms.settings.get().pauseNextEpisode).toBe(false);
    expect(second.atoms.settings.get().prefetchNextStream).toBe(true);
    expect(second.atoms.settings.get().pauseOnVideoClick).toBe(false);
    expect(second.atoms.settings.get().audioDevice).toBe("wasapi/headphones");
    expect(second.atoms.settings.get().chapterOffset).toBe(-2);
    expect(second.atoms.settings.get().audioLanguage).toBe("ja");
    expect(second.atoms.settings.get().subtitleLanguage).toBe("ru");
  });
  it("starts from defaults", () => {
    const store = createPlayerSigStore({ getStorage: () => memoryStorage() });
    expect(store.atoms.volume.get()).toBe(0.2);
    expect(store.atoms.seekMode.get()).toBe("exact");
    expect(store.atoms.alwaysOnTop.get()).toBe(false);
    expect(store.atoms.settings.get()).toEqual(DEFAULT_PLAYER_CONFIG);
  });

  it("keeps a saved keyframe seek preference", () => {
    const storage = memoryStorage();
    const getStorage = () => storage;
    const store = createPlayerSigStore({ getStorage });
    store.setSeekMode("keyframes");
    store.persistor.flush();

    expect(createPlayerSigStore({ getStorage }).atoms.seekMode.get()).toBe("keyframes");
  });

  it("clamps volume into range", () => {
    const store = createPlayerSigStore({ getStorage: () => memoryStorage() });
    store.setVolume(4);
    expect(store.atoms.volume.get()).toBe(1);
    store.setVolume(-2);
    expect(store.atoms.volume.get()).toBe(0);
  });

  it("merges settings patches", () => {
    const store = createPlayerSigStore({ getStorage: () => memoryStorage() });
    store.patchPlayerSettings({ brightness: 120 });
    expect(store.atoms.settings.get().brightness).toBe(120);
    expect(store.atoms.settings.get().contrast).toBe(100);
  });

  it("adopts the legacy playerState envelope once", () => {
    const backing = new Map<string, string>([
      ["playerState", JSON.stringify({ state: { volume: 0.5 }, version: 0 })],
    ]);
    const store = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    expect(store.atoms.volume.get()).toBe(0.5);
    expect(backing.has("iluha.v1.player")).toBe(true);
    expect(backing.has("playerState")).toBe(false);
  });

  it("defaults the always-on-top flag and keeps the stored choice", () => {
    const backing = new Map<string, string>();
    const first = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    expect(first.atoms.alwaysOnTop.get()).toBe(false);
    first.setAlwaysOnTop(true);
    first.persistor.flush();

    const second = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    expect(second.atoms.alwaysOnTop.get()).toBe(true);
  });

  logicPart1();

  it("drops settings an older schema carried and keeps the surviving ones", () => {
    const backing = new Map<string, string>([
      [
        "iluha.v1.player",
        JSON.stringify({
          f: 1,
          store: "player",
          sv: 0,
          ts: 1,
          data: {
            volume: 0.7,
            hwdec: "cuda",
            removedTopLevel: true,
            settings: { brightness: 150, rotation: 90, flipH: true, blur: 5, stray: 1 },
          },
        }),
      ],
    ]);
    const store = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    expect(store.atoms.volume.get()).toBe(0.7);
    expect(store.atoms.hwdec.get()).toBe("cuda");
    expect(store.atoms.settings.get()).toEqual({ ...DEFAULT_PLAYER_CONFIG, brightness: 150 });
    expect(store.snapshot()).not.toHaveProperty("removedTopLevel");
  });
});

describe("playback atoms", () => {
  const { setup } = logicPart2();

  it("marks the selected track per kind", () => {
    const playback = setup();
    playback.setTracks([
      { id: 1, type: "audio", selected: false },
      { id: 2, type: "audio", selected: false },
    ]);
    playback.markTrackSelected("audio", 2);
    expect(playback.atoms.tracks.get().map((track) => track.selected)).toEqual([false, true]);
  });

  it("seeds the persisted choice over mpv's default track list", () => {
    const playback = setup();
    playback.seedTrackSelection({ audioTrack: 2, subtitleTrack: "no" });
    playback.setTracks([
      { id: 1, type: "audio", selected: true },
      { id: 2, type: "audio", selected: false },
      { id: 5, type: "sub", selected: true },
    ]);
    expect(playback.atoms.tracks.get().map((track) => track.selected)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("prefers the stable track key over a stale numeric id", () => {
    const playback = setup();
    playback.seedTrackSelection({ audioTrack: 1, audioTrackKey: "audio:rus" });
    playback.setTracks([
      { id: 1, type: "audio", lang: "eng", selected: true },
      { id: 2, type: "audio", lang: "rus", selected: false },
    ]);
    expect(playback.atoms.tracks.get().map((track) => track.selected)).toEqual([false, true]);
  });

  it("keeps mpv's selection when the stored track id is missing", () => {
    const playback = setup();
    playback.seedTrackSelection({ audioTrack: 9 });
    playback.setTracks([{ id: 1, type: "audio", selected: true }]);
    expect(playback.atoms.tracks.get()[0]?.selected).toBe(true);
  });

  it("keeps a manual track choice when a later track list arrives", () => {
    const playback = setup();
    playback.seedTrackSelection({ audioTrack: 1 });
    playback.setTracks([
      { id: 1, type: "audio", selected: true },
      { id: 2, type: "audio", selected: false },
    ]);
    playback.markTrackSelected("audio", 2);
    playback.setTracks([
      { id: 1, type: "audio", selected: true },
      { id: 2, type: "audio", selected: false },
    ]);
    expect(playback.atoms.tracks.get().map((track) => track.selected)).toEqual([false, true]);
  });

  it("keeps a close duration hint instead of jolting to mpv's value", () => {
    const playback = setup();
    playback.atoms.durationHint.set(1400);
    playback.setSnapshot({ ...SNAPSHOT, duration: 1400.6 });
    expect(playback.atoms.duration.get()).toBe(1400);
    playback.setSnapshot({ ...SNAPSHOT, duration: 1410 });
    expect(playback.atoms.duration.get()).toBe(1410);
  });

  it("resets to the initial playback state", () => {
    const playback = setup();
    playback.setSnapshot(SNAPSHOT);
    playback.atoms.durationHint.set(1400);
    playback.resetPlayback();
    expect(playback.atoms.timePos.get()).toBe(0);
    expect(playback.atoms.path.get()).toBe("");
    expect(playback.atoms.durationHint.get()).toBe(0);
    expect(playback.atoms.paused.get()).toBe(true);
  });
});

function logicPart1() {
  it("resolves a payload that predates the always-on-top flag", () => {
    const backing = new Map<string, string>([
      [
        "iluha.v1.player",
        JSON.stringify({ f: 1, store: "player", sv: 1, ts: 1, data: { volume: 0.5 } }),
      ],
    ]);
    const store = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    expect(store.atoms.alwaysOnTop.get()).toBe(false);
    expect(store.atoms.volume.get()).toBe(0.5);
  });

  it("defaults the screen mode and keeps the stored choice", () => {
    const backing = new Map<string, string>();
    const first = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    expect(first.atoms.settings.get().playerMode).toBe("normal");
    expect(first.atoms.settings.get().deband).toBe(false);
    first.patchPlayerSettings({ deband: true });
    expect(first.atoms.settings.get().cabinet).toBe("none");
    expect(first.atoms.settings.get().crtCurvature).toBe(0.04);

    first.patchPlayerSettings({ playerMode: "tv", cabinet: "wood", crtCurvature: 0.07 });
    first.persistor.flush();

    const second = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    const settings = second.atoms.settings.get();
    expect(settings.playerMode).toBe("tv");
    expect(settings.deband).toBe(true);
    expect(settings.cabinet).toBe("wood");
    expect(settings.crtCurvature).toBe(0.07);
  });

  it("defaults the section filter and repairs an unknown saved mode", () => {
    const backing = new Map<string, string>();
    const getStorage = () => memoryStorage(backing);
    const first = createPlayerSigStore({ getStorage });
    expect(first.atoms.settings.get().sectionFilter).toBe("on");
    first.patchPlayerSettings({ sectionFilter: "percent" });
    first.persistor.flush();
    expect(createPlayerSigStore({ getStorage }).atoms.settings.get().sectionFilter).toBe("percent");

    const legacy = memoryStorage(
      new Map([
        [
          "iluha.v1.player",
          JSON.stringify({
            f: 1,
            store: "player",
            sv: 1,
            ts: 1,
            data: { settings: { sectionFilter: "invalid" } },
          }),
        ],
      ]),
    );
    expect(
      createPlayerSigStore({ getStorage: () => legacy }).atoms.settings.get().sectionFilter,
    ).toBe("on");
  });

  it("persists the selected loupe renderer and repairs an unknown saved mode", () => {
    const backing = new Map<string, string>();
    const getStorage = () => memoryStorage(backing);
    const first = createPlayerSigStore({ getStorage });
    expect(first.atoms.settings.get().loupeMode).toBe("native");
    first.patchPlayerSettings({ loupeMode: "shader" });
    first.persistor.flush();
    const second = createPlayerSigStore({ getStorage });
    expect(second.atoms.settings.get().loupeMode).toBe("shader");
    second.patchPlayerSettings({ loupeMode: "off" });
    second.persistor.flush();
    expect(createPlayerSigStore({ getStorage }).atoms.settings.get().loupeMode).toBe("off");

    const legacy = memoryStorage(
      new Map([["playerState", JSON.stringify({ state: { settings: { loupeMode: "invalid" } } })]]),
    );
    expect(createPlayerSigStore({ getStorage: () => legacy }).atoms.settings.get().loupeMode).toBe(
      "native",
    );
  });

  it("adds the screen fields to a settings payload that predates them", () => {
    const backing = new Map<string, string>([
      [
        "iluha.v1.player",
        JSON.stringify({
          f: 1,
          store: "player",
          sv: 1,
          ts: 1,
          data: { volume: 0.5, settings: { brightness: 150 } },
        }),
      ],
    ]);
    const store = createPlayerSigStore({ getStorage: () => memoryStorage(backing) });
    const settings = store.atoms.settings.get();
    expect(settings.brightness).toBe(150);
    expect(settings.playerMode).toBe("normal");
    expect(settings.cabinet).toBe("none");
    expect(settings.crtCurvature).toBe(0.04);
  });
}

function logicPart2() {
  function setup(): PlaybackSignalStore {
    return createPlaySigStore();
  }

  it("maps snapshots onto atoms including the pause flag", () => {
    const playback = setup();
    playback.setSnapshot(SNAPSHOT);
    expect(playback.atoms.timePos.get()).toBe(12.5);
    expect(playback.atoms.paused.get()).toBe(false);
    expect(playback.atoms.hasFile.get()).toBe(true);
    expect(playback.atoms.playlistCount.get()).toBe(3);
  });

  it("holds the last duration while a replacement stream is pinned", () => {
    const playback = setup();
    playback.setSnapshot(SNAPSHOT);
    playback.atoms.streamResume.set(12.5);

    playback.setSnapshot({ ...SNAPSHOT, duration: 0, timePos: 12.5 });
    expect(playback.atoms.duration.get()).toBe(1400);

    playback.atoms.streamResume.set(null);
    playback.setSnapshot({ ...SNAPSHOT, duration: 0, timePos: 12.5 });
    expect(playback.atoms.duration.get()).toBe(0);
  });

  it("clears the seek target after consecutive in-tolerance snapshots", () => {
    const playback = setup();
    playback.setSnapshot(SNAPSHOT);
    playback.setSeekTarget(100);
    expect(playback.atoms.seekTarget.get()).toBe(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100.2 });
    expect(playback.atoms.seekTarget.get()).toBe(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100.1 });
    expect(playback.atoms.seekTarget.get()).toBeNull();
  });

  it("keeps the incoming episode resume target until its own snapshots confirm it", () => {
    const playback = setup();
    playback.setSnapshot(SNAPSHOT);
    const path = "/media/next.mkv";
    playback.setSeekTarget(240, path);
    playback.setSnapshot(SNAPSHOT);
    playback.setSnapshot({ ...SNAPSHOT, path, timePos: 0 });
    expect(playback.atoms.seekTarget.get()).toBe(240);
    playback.setSnapshot({ ...SNAPSHOT, path, timePos: 240 });
    playback.setSnapshot({ ...SNAPSHOT, path, timePos: 240 });
    expect(playback.atoms.seekTarget.get()).toBeNull();
  });

  it("resets confirmations when the position leaves tolerance", () => {
    const playback = setup();
    playback.setSnapshot(SNAPSHOT);
    playback.setSeekTarget(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100.2 });
    expect(playback.atoms.seekTarget.get()).toBe(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 50 });
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100.2 });
    expect(playback.atoms.seekTarget.get()).toBe(100);
  });

  it("keeps an unreached seek target across snapshots", () => {
    const playback = setup();
    playback.setSnapshot(SNAPSHOT);
    playback.setSeekTarget(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 10 });
    expect(playback.atoms.seekTarget.get()).toBe(100);
  });

  it("settles seeks only while a target exists", () => {
    const playback = setup();
    playback.settleSeek("");
    expect(playback.atoms.seekSettle.get()).toBe(false);
    playback.setSeekTarget(0.2);
    playback.settleSeek("");
    expect(playback.atoms.seekSettle.get()).toBe(true);
  });

  it("keeps the target while restart is followed by a stale or seeking snapshot", () => {
    const playback = setup();
    playback.setSnapshot({ ...SNAPSHOT, timePos: 10 });
    playback.setSeekTarget(100);
    playback.settleSeek(SNAPSHOT.path);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 10 });
    expect(playback.atoms.seekTarget.get()).toBe(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100, seeking: true });
    expect(playback.atoms.seekTarget.get()).toBe(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100, seeking: false });
    expect(playback.atoms.seekTarget.get()).toBeNull();
  });

  it("settles once the position has caught up with the target", () => {
    const playback = setup();
    playback.setSnapshot({ ...SNAPSHOT, timePos: 10 });
    playback.setSeekTarget(100);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100.1 });
    expect(playback.atoms.seekTarget.get()).toBe(100);
    playback.settleSeek("/media/other.mkv");
    expect(playback.atoms.seekSettle.get()).toBe(false);
    playback.settleSeek(SNAPSHOT.path);
    expect(playback.atoms.seekSettle.get()).toBe(true);
    playback.setSnapshot({ ...SNAPSHOT, timePos: 100.1 });
    expect(playback.atoms.seekTarget.get()).toBeNull();
  });

  return { setup };
}
