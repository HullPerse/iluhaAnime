import type {
  TorrentInfoResult,
  PreparationInfo,
  CachedMetadata,
  PreparationInput,
} from "@/types/store/download";
import { confirm } from "@tauri-apps/plugin-dialog";
import { createSignalStore } from "@hullperse/hp_utils/signal";
import { buildSignalAtoms } from "@/lib/core/persistence/persisted.utils";

import { systemApi } from "@/api/system.api";
import { torrentApi } from "@/api/torrent.api";
import { tr } from "@/lib/locale/i18n.utils";
import { torrentErrorText } from "@/lib/torrent/torrent.common.utils";
import { ipcErrorCode } from "@/lib/core/system/ipc.error.utils";
import { attempt, reportBackgroundError, withFallback } from "@hullperse/hp_utils/attempt";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { getCachedMetadata, putCachedMetadata } from "@/lib/torrent/metadata.cache.utils";
import { cacheAtoms, setLastSaveDir } from "@/store/cache.store";
import {
  beginConfirmation,
  beginDirectPrep,
  beginNextPreparation,
  cancelPreparation,
  confirmationSettled,
  enqueuePreparation,
  initPrepState,
  isConfirming,
  isPreparing,
  preparationFailed,
  preparationSucceeded,
} from "@/lib/torrent/preparation.utils";
import {
  clearPrevTorrIfNeeded,
  hasConflictSelection,
  pickSaveDir,
  selectionBytesNeed,
  resolveOnlyFiles,
  startPendingDownload,
} from "@/store/download/download.helpers";
import type { TorrentData, TorrentSignalStore } from "@/types/core/download";
import type { PreparationState } from "@/types/torrent/preparation";
import type { PickerTorrent } from "@/types/torrent/torrent";

async function resolveTorrSaveDir(
  {
    preparation,
    failPreparation,
  }: { preparation: () => PreparationState; failPreparation: (token: number) => void },
  token: number,
): Promise<string | null> {
  if (!isPreparing(preparation(), token)) return null;
  const existing = cacheAtoms.lastSaveDir.get();

  if (existing) return existing;

  const dir = await pickSaveDir();

  if (!isPreparing(preparation(), token)) return null;

  if (!dir) {
    failPreparation(token);

    return null;
  }

  setLastSaveDir(dir);

  return dir;
}

function cacheTorrentMeta(
  atoms: TorrentSignalStore["atoms"],
  key: string,
  result: TorrentInfoResult,
): void {
  const cache = putCachedMetadata(atoms.metadataCache.get(), key, {
    name: result.name,
    files: result.files,
    conflictingFiles: result.conflicting_files,
    hasCommonFolder: result.has_common_folder,
  });
  atoms.metadataCache.set(cache);
}

function createTorrHandle({
  atoms,
  preparation,
  setPreparation,
  prepareInput,
  prepareNextInQueue,
}: {
  atoms: TorrentSignalStore["atoms"];
  preparation: () => PreparationState;
  setPreparation: (next: PreparationState) => void;
  prepareInput: ReturnType<typeof logicPart1>["prepareInput"];
  prepareNextInQueue: () => void;
}): TorrentSignalStore {
  const handle: TorrentSignalStore = {
    atoms,
    cancelDownload: async () => {
      const cancelled = cancelPreparation(preparation());
      setPreparation(cancelled.state);

      if (cancelled.pending?.id) {
        const [, error] = await attempt(torrentApi.removeTorrent(cancelled.pending.id, false));

        if (error) showError(tr("download.error.cancel"), formatErrorDetail(error));
      }

      prepareNextInQueue();
    },
    confirmDownload: async (selectedIndices, saveDir, subFolder, sequential) => {
      const confirmation = beginConfirmation(preparation());

      if (!confirmation) return;
      setPreparation(confirmation.state);
      const { pending, token } = confirmation;
      const stillConfirming = () => isConfirming(preparation(), token);

      if (hasConflictSelection(pending, selectedIndices)) {
        const overwrite = await confirm(tr("download.confirm.overwrite"));

        if (!stillConfirming()) return;

        if (!overwrite) {
          setPreparation(confirmationSettled(preparation(), token, false));

          return;
        }
      }

      setLastSaveDir(saveDir);
      await clearPrevTorrIfNeeded(pending.id);

      if (!stillConfirming()) return;

      const onlyFiles = resolveOnlyFiles(pending.files, selectedIndices);
      const requiredBytes = selectionBytesNeed(pending, selectedIndices);
      const id = await startPendingDownload(
        pending,
        saveDir,
        onlyFiles,
        subFolder,
        sequential ?? false,
        requiredBytes,
      );

      if (!stillConfirming()) {
        if (id !== undefined) {
          const [, rollbackError] = await attempt(torrentApi.removeTorrent(id, false));

          if (rollbackError) reportBackgroundError("torrent.confirm.rollback", rollbackError);
        }

        return;
      }

      if (id === undefined) {
        setPreparation(confirmationSettled(preparation(), token, false));

        return;
      }

      if (pending.origin) {
        const [, sourceError] = await attempt(
          torrentApi.setTorrentSource(id, pending.origin, undefined),
        );

        if (sourceError) reportBackgroundError("torrent.origin.save", sourceError);

        if (!stillConfirming()) {
          const [, rollbackError] = await attempt(torrentApi.removeTorrent(id, false));

          if (rollbackError) reportBackgroundError("torrent.confirm.rollback", rollbackError);

          return;
        }
      }

      setPreparation(confirmationSettled(preparation(), token, true));
      prepareNextInQueue();
    },
    getTorrentLimits: (id) =>
      withFallback(torrentApi.getTorrentLimits(id), {
        downloadBps: null,
        uploadBps: null,
      }),
    queueTorrentFiles: (filePaths) => {
      const next = enqueuePreparation(preparation(), filePaths);

      if (next === preparation()) return;
      setPreparation(next);
      prepareNextInQueue();
    },
    prepareNextInQueue,
    prepareTorrentDownload: async (magnet, info) => {
      const begun = beginDirectPrep(preparation());

      if (!begun) return;
      setPreparation(begun.state);
      await prepareInput(begun.token, { kind: "magnet", magnet, info });
    },
    prepareTorrentDownloadFromFile: async (filePath, info) => {
      const begun = beginDirectPrep(preparation());

      if (!begun) return;
      setPreparation(begun.state);
      await prepareInput(begun.token, { kind: "file", path: filePath, info });
    },
    prepareTorrentDownloadFromBytes: async (fileBytes, info) => {
      const begun = beginDirectPrep(preparation());

      if (!begun) return;
      setPreparation(begun.state);
      await prepareInput(begun.token, { kind: "bytes", bytes: fileBytes, info });
    },
    setSpeedLimits: async (limits) => {
      atoms.limits.set(limits);
      const downloadBps = limits.download !== null ? limits.download * 1024 : null;
      const uploadBps = limits.upload !== null ? limits.upload * 1024 : null;
      const [, error] = await attempt(torrentApi.setGlobalSpeedLimits(downloadBps, uploadBps));

      if (error) showError(tr("download.error.limit"), formatErrorDetail(error));
    },
    setTorrentLimits: async (id, limits, infoHash) => {
      if (!Number.isInteger(id)) return;
      const downloadBps =
        limits.download !== null && limits.download > 0 ? Math.round(limits.download * 1024) : null;
      const uploadBps =
        limits.upload !== null && limits.upload > 0 ? Math.round(limits.upload * 1024) : null;
      const [, error] = await attempt(
        torrentApi.setTorrentLimits(id, { downloadBps, uploadBps }, infoHash),
      );

      if (error) {
        showError(
          tr("download.error.set.limits"),
          torrentErrorText(error.message, tr, ipcErrorCode(error)),
        );
      }
    },
  };

  return handle;
}

function pendingFromResult(
  base: { magnet?: string; fileBytes?: number[] },
  info: PreparationInfo | undefined,
  result: TorrentInfoResult,
): PickerTorrent {
  return {
    ...base,
    id: result.id,
    name: result.name,
    files: result.files,
    conflictingFiles: result.conflicting_files,
    hasCommonFolder: result.has_common_folder,
    seeders: info?.seeders,
    origin: info?.origin,
  };
}

function pendingFromCache(
  base: { magnet?: string; fileBytes?: number[] },
  info: PreparationInfo | undefined,
  cached: CachedMetadata,
): PickerTorrent {
  return {
    ...base,
    id: 0,
    name: cached.name,
    files: cached.files,
    conflictingFiles: cached.conflictingFiles,
    hasCommonFolder: cached.hasCommonFolder,
    seeders: info?.seeders,
    origin: info?.origin,
  };
}

function createTorrSigStore(): TorrentSignalStore {
  const store = createSignalStore();
  const initial: TorrentData = {
    limits: { download: null, upload: null },
    metadataCache: new Map(),
    preparation: initPrepState(),
    opInFlight: {},
    lastActiveAt: {},
  };
  const atoms = buildSignalAtoms(store, initial);

  const preparation = () => atoms.preparation.get();
  const setPreparation = (next: PreparationState) => atoms.preparation.set(next);

  const rememberMetadata = (key: string, result: TorrentInfoResult) =>
    cacheTorrentMeta(atoms, key, result);

  function failPreparation(token: number): void {
    const current = preparation();

    if (!isPreparing(current, token)) return;
    setPreparation(preparationFailed(current, token));
    prepareNextInQueue();
  }

  function prepareNextInQueue(): void {
    const begun = beginNextPreparation(preparation());

    if (!begun) return;
    setPreparation(begun.state);
    const input: PreparationInput =
      begun.source.kind === "magnet"
        ? { kind: "magnet", magnet: begun.source.value }
        : { kind: "file", path: begun.source.value };
    ignore(prepareInput(begun.token, input));
  }

  const resolveSaveDir = (token: number) =>
    resolveTorrSaveDir({ preparation, failPreparation }, token);

  async function prepareMagnet(
    token: number,
    input: { magnet: string; info?: PreparationInfo },
    saveDir: string,
  ): Promise<void> {
    const cached = getCachedMetadata(atoms.metadataCache.get(), input.magnet);

    if (cached) {
      setPreparation(
        preparationSucceeded(
          preparation(),
          token,
          pendingFromCache({ magnet: input.magnet }, input.info, cached),
        ),
      );

      return;
    }

    const [result, error] = await attempt(torrentApi.getTorrentInfo(input.magnet, saveDir));

    if (!isPreparing(preparation(), token)) return;

    if (error) {
      showError(tr("download.error.get.info"), formatErrorDetail(error));
      failPreparation(token);

      return;
    }

    if (!result) {
      failPreparation(token);

      return;
    }

    rememberMetadata(input.magnet, result);
    setPreparation(
      preparationSucceeded(
        preparation(),
        token,
        pendingFromResult({ magnet: input.magnet }, input.info, result),
      ),
    );
  }

  async function prepareFile(
    token: number,
    input: { path: string; info?: PreparationInfo },
    saveDir: string,
  ): Promise<void> {
    const [fileBytes, readError] = await attempt(systemApi.readFileBytes(input.path));

    if (!isPreparing(preparation(), token)) return;

    if (readError) {
      showError(tr("download.error.read.file"), formatErrorDetail(readError));
      failPreparation(token);

      return;
    }

    if (!fileBytes) {
      failPreparation(token);

      return;
    }

    const cached = getCachedMetadata(atoms.metadataCache.get(), input.path);

    if (cached) {
      setPreparation(
        preparationSucceeded(
          preparation(),
          token,
          pendingFromCache({ fileBytes }, input.info, cached),
        ),
      );

      return;
    }

    const [result, error] = await attempt(torrentApi.getTorrInfoFromFile(fileBytes, saveDir));

    if (!isPreparing(preparation(), token)) return;

    if (error) {
      showError(tr("download.error.get.info"), formatErrorDetail(error));
      failPreparation(token);

      return;
    }

    if (!result) {
      failPreparation(token);

      return;
    }

    rememberMetadata(input.path, result);
    setPreparation(
      preparationSucceeded(
        preparation(),
        token,
        pendingFromResult({ fileBytes }, input.info, result),
      ),
    );
  }

  const { prepareInput } = logicPart1({
    preparation,
    failPreparation,
    setPreparation,
    pendingFromResult,
    resolveSaveDir,
    prepareMagnet,
    prepareFile,
  });

  return createTorrHandle({ atoms, preparation, setPreparation, prepareInput, prepareNextInQueue });
}

const torrents = createTorrSigStore();

export const torrentAtoms = torrents.atoms;
export const cancelTorrentDownload = torrents.cancelDownload;
export const confirmTorrDownload = torrents.confirmDownload;
export const getTorrentLimits = torrents.getTorrentLimits;
export const queueTorrentFiles = torrents.queueTorrentFiles;
export const prepTorrDownload = torrents.prepareTorrentDownload;
export const prepareTorrFromBytes = torrents.prepareTorrentDownloadFromBytes;
export const setTorrentSpeedLimits = torrents.setSpeedLimits;
export const setTorrentLimits = torrents.setTorrentLimits;

function logicPart1({
  preparation,
  failPreparation,
  setPreparation,
  pendingFromResult,
  resolveSaveDir,
  prepareMagnet,
  prepareFile,
}: {
  preparation: () => import("@/types/torrent/preparation").PreparationState;
  failPreparation: (token: number) => void;
  setPreparation: (next: import("@/types/torrent/preparation").PreparationState) => void;
  pendingFromResult: (
    base: { magnet?: string | undefined; fileBytes?: number[] | undefined },
    info: import("@/types/store/download").PreparationInfo | undefined,
    result: import("@/types/api/torrent").TorrentInfoResult,
  ) => import("@/types/torrent/torrent").PickerTorrent;
  resolveSaveDir: (token: number) => Promise<string | null>;
  prepareMagnet: (
    token: number,
    input: { magnet: string; info?: import("@/types/store/download").PreparationInfo | undefined },
    saveDir: string,
  ) => Promise<void>;
  prepareFile: (
    token: number,
    input: { path: string; info?: import("@/types/store/download").PreparationInfo | undefined },
    saveDir: string,
  ) => Promise<void>;
}) {
  async function prepareBytes(
    token: number,
    input: { bytes: number[]; info?: PreparationInfo },
    saveDir: string,
  ): Promise<void> {
    const [result, error] = await attempt(torrentApi.getTorrInfoFromFile(input.bytes, saveDir));

    if (!isPreparing(preparation(), token)) return;

    if (error) {
      showError(tr("download.error.get.info"), formatErrorDetail(error));
      failPreparation(token);

      return;
    }

    if (!result) {
      failPreparation(token);

      return;
    }

    setPreparation(
      preparationSucceeded(
        preparation(),
        token,
        pendingFromResult({ fileBytes: input.bytes }, input.info, result),
      ),
    );
  }

  async function prepareInput(token: number, input: PreparationInput): Promise<void> {
    const saveDir = await resolveSaveDir(token);

    if (saveDir === null) return;

    if (input.kind === "magnet") {
      await prepareMagnet(token, input, saveDir);

      return;
    }

    if (input.kind === "file") {
      await prepareFile(token, input, saveDir);

      return;
    }

    await prepareBytes(token, input, saveDir);
  }

  return { prepareInput };
}
