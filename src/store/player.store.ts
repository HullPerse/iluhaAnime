import { SCHEMA_VERSIONS } from "@/config/persistence/schema.versions.config";
import { normChapterOff } from "@/lib/core/player/chapter.utils";
import { clampFadeSeconds } from "@/lib/player/fade.utils";
import { DEFAULT_VOLUME } from "@/config/player/video.config";
import { buildMirrorAtoms, createPersistCtx } from "@/lib/core/persistence/persisted.utils";
import { isRecord } from "@/lib/core/text/record.utils";
import { resolveWithDefaults } from "@/lib/core/persistence/migrate.utils";
import { attemptSync } from "@hullperse/hp_utils/attempt";
import type { SignalStoreOptions } from "@/types/store/options";
import type { PlayerData, PlayerSignalStore } from "@/types/store/player";
import type { PlayerSettings, SectionFilterMode } from "@/types/player/video.player";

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

  if (data.settings.loupeMode !== "off") {
    data.settings.loupeMode = "native";
  }
  if (data.hwdec === "cuda") data.hwdec = "d3d11va";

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
    },
  };

  finishAdopt(() => ({ ...mirror }), { remove: "playerState" });

  return handle;
}

const player = createPlayerSigStore();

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
