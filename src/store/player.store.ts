import { SCHEMA_VERSIONS } from "@/config/persistence/schema.versions.config";
import { normChapterOff } from "@/lib/core/player/chapter.utils";
import { mergeDetectedSections } from "@/lib/player/detected.sections.utils";
import { clampFadeSeconds } from "@/lib/player/fade.utils";
import { DEFAULT_VOLUME } from "@/config/player/video.config";
import { Debouncer } from "@hullperse/hp_utils/debounce";
import {
  applyAtomValues,
  buildMirrorAtoms,
  buildSignalAtoms,
  createPersistCtx,
} from "@/lib/core/persistence/persisted.utils";
import { isRecord } from "@/lib/core/text/record.utils";
import { createSignalStore } from "@hullperse/hp_utils/signal";
import type { Cell } from "@/types/core/signal";
import { resolveWithDefaults } from "@/lib/core/persistence/migrate.utils";
import { attemptSync } from "@hullperse/hp_utils/attempt";
import { applyTrackChange, normalizeTrackSeed } from "@/lib/player/track.selection.utils";
import { resolveTrackId } from "@/lib/player/track.identity.utils";
import type { SignalStoreOptions } from "@/types/store/options";
import type {
  PlaybackData,
  PlaybackSignalStore,
  PlayerData,
  PlayerSignalStore,
} from "@/types/store/player";
import type {
  MpvTrack,
  PlaybackSnapshot,
  DetectedSection,
  MpvChapter,
  PlayerSettings,
  SectionFilterMode,
  StreamOpen,
  TrackSeed,
} from "@/types/player/video.player";

export const PLAYER_SCHEMA_VERSION = SCHEMA_VERSIONS.player;

const SECTION_FILTER_MODES: ReadonlySet<SectionFilterMode> = new Set(["off", "percent", "on"]);

function normSecFilter(mode: SectionFilterMode): SectionFilterMode {
  return SECTION_FILTER_MODES.has(mode) ? mode : "on";
}

export const DEFAULT_PLAYER_CONFIG: PlayerSettings = {
  chapterOffset: 0,
  sectionDetection: "off",
  sectionFilter: "on",
  audioDevice: "auto",
  audioLanguage: "",
  subtitleLanguage: "",
  pauseNextEpisode: true,
  fadeSeconds: 0,
  prefetchNextStream: false,
  pauseOnVideoClick: true,
  loupeMode: "native",
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  playerMode: "normal",
  cabinet: "none",
  crtCurvature: 0.04,
  subFontSize: 18,
  subFontFamily: "Arial",
  subColor: "#ffffff",
  subBgOpacity: 0,
  subBgColor: "#000000",
  toneMap: "auto",
  targetPeak: 1000,
  hdrComputePeak: false,
  targetPrim: "auto",
  targetTrc: "auto",
  deband: false,
  loudnorm: false,
};

const INITIAL_PLAYBACK: PlaybackData = {
  mediaTitle: undefined,
  icyTitle: undefined,
  seekable: undefined,
  network: undefined,
  ready: false,
  hasFile: false,
  timePos: 0,
  duration: 0,
  durationHint: 0,
  paused: true,
  eofReached: false,
  speed: 1,
  muted: false,
  playlistIndex: -1,
  playlistCount: 0,
  path: "",
  tracks: [],
  chapters: [],
  seekTarget: null,
  streamResume: null,
  seekSettle: false,
  fpsRender: undefined,
  fpsVideo: undefined,
  dropCount: undefined,
  cacheDuration: undefined,
  cacheBufferingState: undefined,
  cacheSpeed: undefined,
  cacheBytes: undefined,
  cacheStart: undefined,
  cacheEnd: undefined,
  cacheIdle: undefined,
  seekableRanges: undefined,
  pausedForCache: undefined,
  hwdecCurrent: undefined,
  videoWidth: undefined,
  videoHeight: undefined,
};

export const SEEK_TARGET_TOLERANCE = 0.4;
const SEEK_CONFIRMATIONS = 2;
const SEEK_TARGET_RESET_MS = 2500;
const DUR_HINT_TOL = 1.5;

const DEFAULT_PLAYER_DATA: PlayerData = {
  volume: DEFAULT_VOLUME,
  folderPaths: [],
  eofMode: "none",
  hwdec: "auto-safe",
  seekMode: "exact",
  autoHide: false,
  alwaysOnTop: false,
  profile: "basic",
  settings: { ...DEFAULT_PLAYER_CONFIG },
};

function readLegacyPlayer(
  getStorage: () => Storage | undefined,
): { data: Record<string, unknown>; schemaVersion: number } | null {
  const [storage, storageError] = attemptSync(() => getStorage());

  if (storageError !== null || !storage) return null;
  const [raw, readError] = attemptSync(() => storage.getItem("playerState"));

  if (readError !== null || !raw) return null;
  const [parsed, parseError] = attemptSync((): unknown => JSON.parse(raw));

  if (parseError !== null || !isRecord(parsed)) return null;
  const stored = isRecord(parsed.state) ? parsed.state : parsed;

  return {
    data: { ...migratePlayerData(stored) },
    schemaVersion: PLAYER_SCHEMA_VERSION,
  };
}

function migratePlayerData(persistedState: unknown): PlayerData {
  if (!isRecord(persistedState)) return { ...DEFAULT_PLAYER_DATA };
  const resolved = resolveWithDefaults(persistedState, { ...DEFAULT_PLAYER_DATA });
  const data: PlayerData = { ...DEFAULT_PLAYER_DATA, ...resolved };

  data.settings.chapterOffset = normChapterOff(data.settings.chapterOffset);

  if (!["off", "missing", "prefer"].includes(data.settings.sectionDetection)) {
    data.settings.sectionDetection = "off";
  }

  data.settings.sectionFilter = normSecFilter(data.settings.sectionFilter);

  data.settings.fadeSeconds = clampFadeSeconds(data.settings.fadeSeconds);

  if (data.settings.loupeMode !== "shader" && data.settings.loupeMode !== "off") {
    data.settings.loupeMode = "native";
  }

  return data;
}

export function createPlayerSigStore(options: SignalStoreOptions = {}): PlayerSignalStore {
  const { store, persistor, finishAdopt } = createPersistCtx({
    storeName: "player",
    short: "player",
    schemaVersion: PLAYER_SCHEMA_VERSION,
    getStorage: options.getStorage,
    debounceMs: options.debounceMs,
    onFallback: (get) => readLegacyPlayer(get),
  });

  const persisted = persistor.read();
  const data: PlayerData = persisted
    ? migratePlayerData(persisted.data)
    : { ...DEFAULT_PLAYER_DATA };
  const mirror: Record<string, unknown> = { ...data };
  const atoms = buildMirrorAtoms(store, data, mirror);

  store.subscribeAll(() => {
    persistor.write(mirror);
  });

  const handle: PlayerSignalStore = {
    atoms,
    persistor,
    snapshot: () => ({ ...mirror }) as PlayerData,
    subscribeAll: (fn) => store.subscribeAll(fn),
    setVolume: (volume) => atoms.volume.set(Math.min(1, Math.max(0, volume))),
    setFolderPaths: (paths) => atoms.folderPaths.set(paths),
    setEofMode: (mode) => atoms.eofMode.set(mode),
    setHwdec: (mode) => atoms.hwdec.set(mode),
    setSeekMode: (mode) => atoms.seekMode.set(mode),
    setAutoHide: (autoHide) => atoms.autoHide.set(autoHide),
    setAlwaysOnTop: (alwaysOnTop) => atoms.alwaysOnTop.set(alwaysOnTop),
    setProfile: (profile) => atoms.profile.set(profile),
    patchPlayerSettings: (patch) => {
      const settings = { ...atoms.settings.get(), ...patch };
      settings.chapterOffset = normChapterOff(settings.chapterOffset);

      if (!["off", "missing", "prefer"].includes(settings.sectionDetection)) {
        settings.sectionDetection = "off";
      }

      settings.sectionFilter = normSecFilter(settings.sectionFilter);

      settings.fadeSeconds = clampFadeSeconds(settings.fadeSeconds);
      atoms.settings.set(settings);

      if (patch.sectionDetection !== undefined || patch.sectionFilter !== undefined) {
        playback.refreshChapters();
      }
    },
  };

  finishAdopt(() => ({ ...mirror }), { remove: "playerState" });

  return handle;
}

function setIfChanged<T>(atom: Cell<T>, value: T): void {
  if (!Object.is(atom.get(), value)) atom.set(value);
}

function applyTrackSeed(tracks: MpvTrack[], trackSeed: TrackSeed | null): MpvTrack[] {
  if (!trackSeed) return tracks;
  const { audioTrack, audioTrackKey, subtitleTrack, subtitleTrackKey } = trackSeed;
  const audioId = resolveTrackId(tracks, "audio", audioTrack, audioTrackKey);
  const subId = resolveTrackId(
    tracks,
    "sub",
    subtitleTrack === "no" ? undefined : subtitleTrack,
    subtitleTrackKey,
  );
  const audioExists =
    audioId !== undefined && tracks.some((track) => track.type === "audio" && track.id === audioId);
  const subExists =
    subId !== undefined && tracks.some((track) => track.type === "sub" && track.id === subId);

  return tracks.map((track) => {
    if (track.type === "audio" && audioExists) {
      return { ...track, selected: track.id === audioId };
    }

    if (track.type === "sub") {
      if (subtitleTrack === "no") return { ...track, selected: false };

      if (subExists) return { ...track, selected: track.id === subId };
    }

    return track;
  });
}

function syncChapterAtoms(
  atoms: PlaybackSignalStore["atoms"],
  playerAtoms: PlayerSignalStore["atoms"],
  chapterState: { source: MpvChapter[]; sections: DetectedSection[]; path: string },
): void {
  const { sectionDetection: mode, sectionFilter } = playerAtoms.settings.get();
  const sections = chapterState.path === atoms.path.get() ? chapterState.sections : [];
  atoms.chapters.set(mergeDetectedSections(chapterState.source, sections, mode, sectionFilter));
}

function createSeekReset(
  atoms: PlaybackSignalStore["atoms"],
  seekState: { confirm: number; path: string | undefined },
): Debouncer<[]> {
  return new Debouncer<[]>(
    () => {
      seekState.confirm = 0;

      if (atoms.seekTarget.get() !== null) {
        atoms.seekTarget.set(null);
        atoms.seekSettle.set(false);
      }
    },
    { wait: SEEK_TARGET_RESET_MS },
  );
}

function resolveNextSeekTarget(
  atoms: PlaybackSignalStore["atoms"],
  seekState: { confirm: number; path: string | undefined },
  snapshot: PlaybackSnapshot,
): number | null {
  const seekTarget = atoms.seekTarget.get();

  if (seekTarget === null) {
    seekState.confirm = 0;

    return null;
  }

  const fileChanged = snapshot.path !== atoms.path.get();

  if (seekState.path !== undefined && snapshot.path !== seekState.path && !fileChanged) {
    seekState.confirm = 0;

    return seekTarget;
  }

  if (snapshot.path !== seekState.path && fileChanged) {
    seekState.confirm = 0;

    return null;
  }

  const reached =
    !snapshot.seeking && Math.abs(snapshot.timePos - seekTarget) <= SEEK_TARGET_TOLERANCE;

  if (!reached) {
    seekState.confirm = 0;

    return seekTarget;
  }

  seekState.confirm += 1;

  if (atoms.seekSettle.get() || seekState.confirm >= SEEK_CONFIRMATIONS) {
    seekState.confirm = 0;

    return null;
  }

  return seekTarget;
}

function createTrackControl(atoms: PlaybackSignalStore["atoms"]) {
  let trackSeed: TrackSeed | null = null;
  const seededTracks = (tracks: MpvTrack[]) => applyTrackSeed(tracks, trackSeed);

  return {
    markTrackSelected: (kind: "audio" | "sub", id: number | "no", identity?: string) => {
      const changed = applyTrackChange(atoms.tracks.get(), trackSeed, { kind, id, identity });

      trackSeed = changed.seed;
      atoms.tracks.set(changed.tracks);
    },
    seedTrackSelection: (seed: TrackSeed) => {
      trackSeed = normalizeTrackSeed(seed);
      atoms.tracks.set(seededTracks(atoms.tracks.get()));
    },
    getTrackSeed: () => (trackSeed ? { ...trackSeed } : null),
    writeTrackSelection: (tracks: MpvTrack[], seed: TrackSeed | null) => {
      trackSeed = seed ? { ...seed } : null;
      atoms.tracks.set(tracks);
    },
    setTracks: (tracks: MpvTrack[]) => atoms.tracks.set(seededTracks(tracks)),
    reset: () => {
      trackSeed = null;
    },
  };
}

export function createPlaySigStore(): PlaybackSignalStore {
  const store = createSignalStore();
  const atoms = buildSignalAtoms(store, { ...INITIAL_PLAYBACK });
  const atStart = store.derive([atoms.timePos], ([timePos]) => (timePos as number) === 0);
  const isLive = store.derive(
    [atoms.network, atoms.seekable],
    ([network, seekable]) => network === true && seekable === false,
  );
  const atEnd = store.derive(
    [atoms.timePos, atoms.duration, atoms.durationHint],
    ([timePos, duration, hint]) => {
      const total = (duration as number) > 0 ? (duration as number) : (hint as number);

      return total > 0 && timePos === total;
    },
  );

  const trackSelection = createTrackControl(atoms);
  const streamSession = store.atom<StreamOpen | null>("playback.streamSession", null);
  const streamRequest = store.atom("playback.streamRequest", 0);
  const chapterState = { source: [] as MpvChapter[], sections: [] as DetectedSection[], path: "" };
  const publishChapters = () => syncChapterAtoms(atoms, playerAtoms, chapterState);

  const seekState = { confirm: 0, path: undefined as string | undefined };
  const seekReset = createSeekReset(atoms, seekState);
  const armSeekReset = (): void => {
    seekReset.maybeExecute();
  };

  const nextSeekTarget = (snapshot: PlaybackSnapshot) =>
    resolveNextSeekTarget(atoms, seekState, snapshot);

  return {
    atoms,
    atStart,
    isLive,
    atEnd,
    subscribeAll: (fn) => store.subscribeAll(fn),
    setSnapshot: (snapshot) => {
      const fileChanged = snapshot.path !== atoms.path.get();
      const seekTarget = nextSeekTarget(snapshot);

      const pinned = atoms.streamResume.get() !== null;
      const hint = atoms.durationHint.get();
      const keepHint =
        snapshot.duration > 0 && hint > 0 && Math.abs(snapshot.duration - hint) <= DUR_HINT_TOL;
      const nextDuration =
        pinned && snapshot.duration <= 0
          ? atoms.duration.get()
          : keepHint
            ? hint
            : snapshot.duration;
      const nextSeekSettle = seekTarget === null ? false : atoms.seekSettle.get();
      store.batch(() => {
        if (!atoms.ready.get()) atoms.ready.set(true);
        setIfChanged(atoms.hasFile, snapshot.path !== "");
        setIfChanged(atoms.timePos, snapshot.timePos);
        setIfChanged(atoms.duration, nextDuration);
        setIfChanged(atoms.paused, snapshot.pause);
        setIfChanged(atoms.eofReached, snapshot.eofReached);
        setIfChanged(atoms.speed, snapshot.speed);
        setIfChanged(atoms.muted, snapshot.muted);
        setIfChanged(atoms.playlistIndex, snapshot.playlistIndex);
        setIfChanged(atoms.playlistCount, snapshot.playlistCount);
        setIfChanged(atoms.path, snapshot.path);
        setIfChanged(atoms.seekable, snapshot.seekable);
        setIfChanged(atoms.network, snapshot.network);
        setIfChanged(atoms.mediaTitle, snapshot.mediaTitle);
        setIfChanged(atoms.icyTitle, snapshot.icyTitle);
        setIfChanged(atoms.fpsRender, snapshot.fpsRender);
        setIfChanged(atoms.fpsVideo, snapshot.fpsVideo);
        setIfChanged(atoms.dropCount, snapshot.dropCount);
        setIfChanged(atoms.cacheDuration, snapshot.cacheDuration);
        setIfChanged(atoms.cacheBufferingState, snapshot.cacheBufferingState);
        setIfChanged(atoms.cacheSpeed, snapshot.cacheSpeed);
        setIfChanged(atoms.cacheBytes, snapshot.cacheBytes);
        setIfChanged(atoms.cacheStart, snapshot.cacheStart);
        setIfChanged(atoms.cacheEnd, snapshot.cacheEnd);
        setIfChanged(atoms.cacheIdle, snapshot.cacheIdle);
        setIfChanged(atoms.seekableRanges, snapshot.seekableRanges);
        setIfChanged(atoms.pausedForCache, snapshot.pausedForCache);
        setIfChanged(atoms.hwdecCurrent, snapshot.hwdecCurrent);
        setIfChanged(atoms.videoWidth, snapshot.videoWidth);
        setIfChanged(atoms.videoHeight, snapshot.videoHeight);
        setIfChanged(atoms.seekTarget, seekTarget);
        setIfChanged(atoms.seekSettle, nextSeekSettle);
      });

      if (fileChanged) {
        chapterState.path = "";
        chapterState.sections = [];
        publishChapters();
      }
    },
    setSeekTarget: (time, expectedPath = atoms.path.get()) => {
      if (time !== null) armSeekReset();
      seekState.confirm = 0;
      seekState.path = time === null ? undefined : expectedPath;
      atoms.seekTarget.set(time);
      atoms.seekSettle.set(false);
    },
    settleSeek: (path) => {
      if (atoms.seekTarget.get() !== null && path === atoms.path.get()) {
        atoms.seekSettle.set(true);
      }
    },
    setPaused: (paused) => atoms.paused.set(paused),
    setMuted: (muted) => atoms.muted.set(muted),
    setPlaybackSpeed: (speed) => atoms.speed.set(speed),
    markTrackSelected: trackSelection.markTrackSelected,
    seedTrackSelection: trackSelection.seedTrackSelection,
    getTrackSeed: trackSelection.getTrackSeed,
    writeTrackSelection: trackSelection.writeTrackSelection,
    setTracks: trackSelection.setTracks,
    setChapters: (chapters) => {
      chapterState.source = chapters;
      publishChapters();
    },
    setDetectedSections: (path, sections) => {
      if (path !== atoms.path.get()) return;
      chapterState.path = path;
      chapterState.sections = sections;
      publishChapters();
    },
    refreshChapters: publishChapters,
    resetPlayback: () => {
      streamRequest.update((value) => value + 1);
      seekState.confirm = 0;
      seekState.path = undefined;
      trackSelection.reset();
      chapterState.source = [];
      chapterState.sections = [];
      chapterState.path = "";
      store.batch(() => applyAtomValues(atoms, INITIAL_PLAYBACK));
    },
    streamSession,
    streamRequest,
    beginStreamRequest: () => {
      const next = streamRequest.get() + 1;
      streamRequest.set(next);

      return next;
    },
  };
}

const player = createPlayerSigStore();
const playback = createPlaySigStore();

export const playerAtoms = player.atoms;
export const getPlayerSnapshot = player.snapshot;
export function subscribePlayer(listener: () => void): () => void {
  return player.subscribeAll(listener);
}

export const setVolume = player.setVolume;
export const setEofMode = player.setEofMode;
export const setHwdec = player.setHwdec;
export const setSeekMode = player.setSeekMode;
export const setAutoHide = player.setAutoHide;
export const setAlwaysOnTop = player.setAlwaysOnTop;
export const setProfile = player.setProfile;
export const patchPlayerSettings = player.patchPlayerSettings;

export const playbackAtoms = playback.atoms;
export const playbackAtStart = playback.atStart;
export const playbackIsLive = playback.isLive;
export const playbackAtEnd = playback.atEnd;
export function subscribePlayback(listener: () => void): () => void {
  return playback.subscribeAll(listener);
}

export const setPlaybackSnapshot = playback.setSnapshot;
export const setSeekTarget = playback.setSeekTarget;
export const settleSeek = playback.settleSeek;
export const setPlaybackPaused = playback.setPaused;
export const setPlaybackMuted = playback.setMuted;
export const setPlaybackSpeed = playback.setPlaybackSpeed;
export const markTrackSelected = playback.markTrackSelected;
export const seedTrackSelection = playback.seedTrackSelection;
export const readTrackSeed = playback.getTrackSeed;
export const writeTrackSelection = playback.writeTrackSelection;
export const setPlaybackTracks = playback.setTracks;
export const setPlaybackChapters = playback.setChapters;
export const setDetectedSections = playback.setDetectedSections;
export const resetPlayback = playback.resetPlayback;
export const streamSession = playback.streamSession;
export const streamRequest = playback.streamRequest;
export const beginStreamRequest = playback.beginStreamRequest;

export function effectivePlayDur(): number {
  const live = playbackAtoms.duration.get();

  return live > 0 ? live : playbackAtoms.durationHint.get();
}
