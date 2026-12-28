import { SCHEMA_VERSIONS } from "@/config/persistence/schema.versions.config";
import { buildMirrorAtoms, createPersistCtx } from "@/lib/core/persistence/persisted.utils";
import { isRecord } from "@/lib/core/text/record.utils";
import type { SignalStoreOptions } from "@/types/store/options";
import type {
  AnilistNotifsData,
  AnilistNotifsSigStore,
  FriendsData,
  FriendsSignalStore,
} from "@/types/store/anilist";
import { attemptSync } from "@hullperse/hp_utils/attempt";
import { isArray, isInteger, isNumber, isString } from "@hullperse/hp_utils/is";
import type {
  AniListFriendsStore,
  AniListNotifsStore,
  AniListObservation,
  AniListRelease,
  AniUserProfile,
} from "@/types/anilist/anilist";

export const ANILIST_FRIENDS_VER = SCHEMA_VERSIONS.anilistFriends;
export const ANILIST_NOTIF_VER = SCHEMA_VERSIONS.anilistReleaseObservations;

function isValidFriend(
  friend: unknown,
): friend is Record<string, unknown> & { id: number; name: string } {
  if (!isRecord(friend)) return false;

  return (
    isNumber(friend.id) &&
    isInteger(friend.id) &&
    friend.id > 0 &&
    isString(friend.name) &&
    friend.name.trim().length > 0
  );
}

function isAniUserProfile(value: unknown): value is AniUserProfile {
  if (!isRecord(value)) return false;

  return (
    isNumber(value.id) &&
    isInteger(value.id) &&
    value.id > 0 &&
    isString(value.name) &&
    value.name.trim().length > 0 &&
    (value.avatar === null || isString(value.avatar))
  );
}

function normalizeFriend(friend: unknown): AniListFriendsStore["friends"] {
  if (!isValidFriend(friend)) return [];
  const profile =
    isRecord(friend.profile) && friend.profile.id === friend.id && isAniUserProfile(friend.profile)
      ? friend.profile
      : undefined;
  const base: AniListFriendsStore["friends"][number] = {
    id: friend.id,
    name: friend.name.trim(),
    avatar: isString(friend.avatar) ? friend.avatar : null,
    added_at: isNumber(friend.added_at) && friend.added_at > 0 ? friend.added_at : 0,
    ...(profile ? { profile } : {}),
    ...(isNumber(friend.profile_fetched_at)
      ? { profile_fetched_at: friend.profile_fetched_at }
      : {}),
  };

  return [base];
}

function normalizeRelease(release: unknown): AniListRelease | null {
  if (!isRecord(release)) return null;
  const mediaId = release.mediaId;

  if (!isNumber(mediaId) || !(mediaId > 0)) return null;

  return {
    mediaId,
    title: isString(release.title) ? release.title : "",
    episode: isNumber(release.episode) || isString(release.episode) ? release.episode : "?",
    airedAt: isNumber(release.airedAt) && release.airedAt > 0 ? release.airedAt : 0,
    coverUrl: isString(release.coverUrl) ? release.coverUrl : null,
    read: release.read === true,
  };
}

const RELEASE_FEED_CAP = 100;

function normalizeObservation(obs: unknown): AniListObservation {
  if (!isRecord(obs)) {
    return {
      signature: "",
      status: "",
      mediaStatus: "",
      title: "",
      updatedAt: 0,
      nextEpisode: null,
      nextAiringAt: null,
    };
  }

  return {
    signature: isString(obs.signature) ? obs.signature : "",
    status: isString(obs.status) ? obs.status : "",
    mediaStatus: isString(obs.mediaStatus) ? obs.mediaStatus : "",
    title: isString(obs.title) ? obs.title : "",
    updatedAt: isNumber(obs.updatedAt) ? obs.updatedAt : 0,
    nextEpisode: isNumber(obs.nextEpisode) ? obs.nextEpisode : null,
    nextAiringAt: isNumber(obs.nextAiringAt) ? obs.nextAiringAt : null,
  };
}

function migrateObservationsV2(state: Record<string, unknown>): Partial<AniListNotifsStore> {
  const rawObservations = isRecord(state.observations) ? state.observations : {};
  const migrated: Record<string, AniListObservation> = {};

  for (const [key, obs] of Object.entries(rawObservations)) {
    migrated[key] = normalizeObservation(obs);
  }

  return { initialized: state.initialized === true, observations: migrated };
}

export function migrateFriendsData(persistedState: unknown): {
  friends: AniListFriendsStore["friends"];
} {
  if (!isRecord(persistedState)) return { friends: [] };

  return {
    friends: isArray(persistedState.friends) ? persistedState.friends.flatMap(normalizeFriend) : [],
  };
}

export function migrateNotifsData(persistedState: unknown, version: number): AnilistNotifsData {
  if (!isRecord(persistedState)) {
    return {
      initialized: false,
      observations: {},
      releases: [],
      readNotificationIds: [],
      knownListNames: [],
      siteMaxSeenId: 0,
    };
  }

  if (version < 2) {
    const base = migrateObservationsV2(persistedState);

    return {
      initialized: base.initialized ?? false,
      observations: base.observations ?? {},
      releases: [],
      readNotificationIds: [],
      knownListNames: [],
      siteMaxSeenId: 0,
    };
  }

  const rawObservations = isRecord(persistedState.observations) ? persistedState.observations : {};
  const observations: Record<string, AniListObservation> = {};

  for (const [id, obs] of Object.entries(rawObservations)) {
    observations[id] = normalizeObservation(obs);
  }

  const releases = isArray(persistedState.releases)
    ? persistedState.releases.flatMap((item) => {
        const normalized = normalizeRelease(item);

        return normalized ? [normalized] : [];
      })
    : [];

  return {
    initialized: persistedState.initialized === true,
    observations,
    releases,
    readNotificationIds: isArray(persistedState.readNotificationIds)
      ? persistedState.readNotificationIds.filter(
          (id): id is number => isNumber(id) && isInteger(id),
        )
      : [],
    knownListNames: isArray(persistedState.knownListNames)
      ? persistedState.knownListNames.filter(isString)
      : [],
    siteMaxSeenId:
      isNumber(persistedState.siteMaxSeenId) && persistedState.siteMaxSeenId > 0
        ? persistedState.siteMaxSeenId
        : 0,
  };
}

function readLegacyEnvelope(
  getStorage: () => Storage | undefined,
  legacyKey: string,
): { state: unknown; version: number } | null {
  const [storage, storageError] = attemptSync(() => getStorage());

  if (storageError !== null || !storage) return null;
  const [raw, readError] = attemptSync(() => storage.getItem(legacyKey));

  if (readError !== null || !raw) return null;
  const [parsed, parseError] = attemptSync((): unknown => JSON.parse(raw));

  if (parseError !== null || !isRecord(parsed)) return null;

  return {
    state: isRecord(parsed.state) ? parsed.state : parsed,
    version: isNumber(parsed.version) ? parsed.version : 0,
  };
}

export function createFriendsSigStore(options: SignalStoreOptions = {}): FriendsSignalStore {
  const { store, persistor, finishAdopt } = createPersistCtx({
    storeName: "anilistFriends",
    short: "anilist",
    schemaVersion: ANILIST_FRIENDS_VER,
    getStorage: options.getStorage,
    debounceMs: options.debounceMs,
    onFallback: (get) => {
      const legacy = readLegacyEnvelope(get, "anilistFriends");

      if (!legacy) return null;

      return {
        data: { ...migrateFriendsData(legacy.state) },
        schemaVersion: ANILIST_FRIENDS_VER,
      };
    },
  });

  const persisted = persistor.read();
  const persistedFriends = persisted?.data.friends;
  const friends = isArray(persistedFriends) ? persistedFriends.flatMap(normalizeFriend) : [];
  const data: FriendsData = { friends };
  const mirror: Record<string, unknown> = { friends };
  const atoms = buildMirrorAtoms(store, data, mirror);

  store.subscribeAll(() => {
    persistor.write(mirror);
  });

  const handle: FriendsSignalStore = {
    atoms,
    persistor,
    addFriend: (friend) => {
      const current = atoms.friends.get();
      atoms.friends.set(
        current.some((item) => item.id === friend.id)
          ? current.map((item) => (item.id === friend.id ? { ...item, ...friend } : item))
          : [...current, { ...friend, added_at: Date.now() }],
      );
    },
    cacheProfile: (profile) => {
      const current = atoms.friends.get();
      atoms.friends.set(
        current.map((friend) =>
          friend.id === profile.id
            ? {
                ...friend,
                name: profile.name,
                avatar: profile.avatar,
                profile,
                profile_fetched_at: Date.now(),
              }
            : friend,
        ),
      );
    },
    removeFriend: (id) => {
      atoms.friends.set(atoms.friends.get().filter((friend) => friend.id !== id));
    },
  };

  finishAdopt(() => ({ ...mirror }), { remove: "anilistFriends" });

  return handle;
}

const DEF_NOTIFS_DATA: AnilistNotifsData = {
  initialized: false,
  observations: {},
  releases: [],
  readNotificationIds: [],
  knownListNames: [],
  siteMaxSeenId: 0,
};

export function createNotifsStore(options: SignalStoreOptions = {}): AnilistNotifsSigStore {
  const { store, persistor, finishAdopt } = createPersistCtx({
    storeName: "anilistReleaseObservations",
    short: "anilist",
    schemaVersion: ANILIST_NOTIF_VER,
    getStorage: options.getStorage,
    debounceMs: options.debounceMs,
    onFallback: (get) => {
      const legacy = readLegacyEnvelope(get, "anilistReleaseObservations");

      if (!legacy) return null;

      return {
        data: { ...migrateNotifsData(legacy.state, legacy.version) },
        schemaVersion: ANILIST_NOTIF_VER,
      };
    },
  });

  const persisted = persistor.read();
  const data: AnilistNotifsData = persisted
    ? migrateNotifsData(persisted.data, persisted.schemaVersion)
    : { ...DEF_NOTIFS_DATA };
  const mirror: Record<string, unknown> = { ...data };
  const atoms = buildMirrorAtoms(store, data, mirror);

  store.subscribeAll(() => {
    persistor.write(mirror);
  });

  const handle: AnilistNotifsSigStore = {
    atoms,
    persistor,
    saveObservation: (id, observation) => {
      atoms.observations.set({ ...atoms.observations.get(), [id]: observation });
    },
    markOwnListStatus: (mediaId, status) => {
      const key = String(mediaId);
      const observations = atoms.observations.get();
      const prev = observations[key];

      if (!prev || prev.status === status) return;
      atoms.observations.set({ ...observations, [key]: { ...prev, status } });
    },
    addRelease: (release) => {
      const releases = atoms.releases.get();

      const condition = releases.some(
        (item) => item.mediaId === release.mediaId && item.episode === release.episode,
      );

      if (condition) {
        return;
      }
      atoms.releases.set([{ ...release, read: false }, ...releases].slice(0, RELEASE_FEED_CAP));
    },
    setReleaseCovers: (covers) => {
      const releases = atoms.releases.get();
      let changed = false;
      const next = releases.map((item) => {
        const cover = covers[item.mediaId];

        if (!isString(cover) || cover.length === 0 || item.coverUrl === cover) {
          return item;
        }

        changed = true;

        return { ...item, coverUrl: cover };
      });

      if (changed) atoms.releases.set(next);
    },
    markReleasesRead: () => {
      atoms.releases.set(
        atoms.releases.get().map((item) => (item.read ? item : { ...item, read: true })),
      );
    },
    markSiteNotificationsRead: (ids) => {
      const readNotificationIds = atoms.readNotificationIds.get();
      const known = new Set(readNotificationIds);
      let changed = false;

      for (const id of ids) {
        if (!known.has(id)) {
          known.add(id);
          changed = true;
        }
      }

      if (!changed) return;
      atoms.readNotificationIds.set([...known].slice(-500));
    },
    setInitialized: (initialized) => atoms.initialized.set(initialized),
    setKnownListNames: (knownListNames) => atoms.knownListNames.set(knownListNames),
    setSiteMaxSeenId: (id) => {
      if (id > atoms.siteMaxSeenId.get()) atoms.siteMaxSeenId.set(id);
    },
  };

  finishAdopt(() => ({ ...mirror }), { remove: "anilistReleaseObservations" });

  return handle;
}

const friends = createFriendsSigStore();
const anilistNotifications = createNotifsStore();

export const anilistFriendsAtoms = friends.atoms;
export const addAnilistFriend = friends.addFriend;
export const cacheAnilistProfile = friends.cacheProfile;
export const removeAnilistFriend = friends.removeFriend;

export const anilistNotifsAtoms = anilistNotifications.atoms;
export const writeObservation = anilistNotifications.saveObservation;
export const markOwnStatus = anilistNotifications.markOwnListStatus;
export const addAnilistRelease = anilistNotifications.addRelease;
export const setAniReleaseCovers = anilistNotifications.setReleaseCovers;
export const markAniReleasesRead = anilistNotifications.markReleasesRead;
export const markSiteNotifsRead = anilistNotifications.markSiteNotificationsRead;
export const setAnilistInitialized = anilistNotifications.setInitialized;
export const setAnilistListNames = anilistNotifications.setKnownListNames;
export const setSiteMaxSeenId = anilistNotifications.setSiteMaxSeenId;
