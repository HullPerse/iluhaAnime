import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import { useFolderChanged } from "@/hooks/watcher/changes.watcher.hook";
import { createInterval } from "@hullperse/hp_utils/interval";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import {
  desiredFolderPlaylist,
  planLiveInserts,
  planLiveRemovals,
} from "@/lib/core/player/live.playlist.utils";
import {
  buildTorrPlaylist,
  insertPlaylistFiles,
  playPlaylistIndex,
  readPath,
  readPlaylistEntries,
  removePlaylistIndex,
  seekTo,
} from "@/lib/player/playback.utils";
import { folderScanBus } from "@/lib/core/watchers/scan.bus.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { touchesExtensions } from "@/lib/core/watchers/changes.watcher.utils";
import { isSameOrInside, samePath } from "@/lib/core/watchers/paths.watcher.utils";
import { playbackAtoms } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";
import type { PlaylistWatch } from "@/types/player/video.player";
import type { LivePlaylistOptions } from "@/types/core/live.sync";

const LIVE_TORRENT_POLL_MS = 10_000;
const LIVE_TORR_FAIL_LIMIT = 3;

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((path, index) => path === b[index]);
}

async function removePlaylistIndexes(indices: number[]): Promise<void> {
  for (const index of indices) await removePlaylistIndex(index);
}

async function applyRemovals(
  desired: string[],
  previous: string[] | null,
  livePaths: string[],
): Promise<{ base: string[]; removed: string[] } | null> {
  const removalIndices = planLiveRemovals(previous ?? [], desired, livePaths);

  if (removalIndices.length === 0) return { base: livePaths, removed: [] };
  const removed = removalIndices.map((index) => livePaths[index] ?? "");
  const [, removeError] = await attempt(removePlaylistIndexes(removalIndices));

  if (removeError) {
    reportBackgroundError("livePlaylist.remove", removeError);

    return null;
  }

  const [reread, rereadError] = await attempt(readPlaylistEntries());

  if (rereadError || !reread) {
    reportBackgroundError("livePlaylist.read", rereadError ?? new Error("empty playlist entries"));

    return null;
  }

  return { base: reread.map((entry) => entry.filename), removed };
}

async function restoreCurrent(current: string, removed: string[]): Promise<void> {
  if (removed.some((path) => path !== "" && samePath(path, current))) return;
  const [fresh, freshError] = await attempt(readPlaylistEntries());

  if (freshError || !fresh) {
    reportBackgroundError("livePlaylist.verify", freshError ?? new Error("empty playlist entries"));

    return;
  }

  const target = fresh.findIndex((entry) => samePath(entry.filename, current));

  if (target === -1) {
    reportBackgroundError("livePlaylist.verify", new Error("current file left the playlist"));

    return;
  }

  const [, playError] = await attempt(playPlaylistIndex(target));

  if (playError) {
    reportBackgroundError("livePlaylist.restore", playError);

    return;
  }

  const timePos = playbackAtoms.timePos.get();

  if (timePos > 0) {
    const [, seekError] = await attempt(seekTo(timePos));

    if (seekError) reportBackgroundError("livePlaylist.restore", seekError);
  }
}

async function reconcile(
  desired: string[],
  anchor: string,
  previous: string[] | null,
): Promise<"ok" | "stale" | "retry"> {
  const [[live, liveError], current] = await Promise.all([
    attempt(readPlaylistEntries()),
    readPath(),
  ]);

  if (liveError || !live) {
    reportBackgroundError("livePlaylist.read", liveError ?? new Error("empty playlist entries"));

    return "retry";
  }

  const outcome = await applyRemovals(
    desired,
    previous,
    live.map((entry) => entry.filename),
  );

  if (!outcome) return "retry";
  const { base, removed } = outcome;

  const ops = planLiveInserts(desired, base, anchor);

  if (ops.length === 0) {
    return base.some((path) => samePath(path, anchor)) ? "ok" : "stale";
  }

  const [, insertError] = await attempt(insertPlaylistFiles(ops));

  if (insertError) {
    reportBackgroundError("livePlaylist.insert", insertError);

    return "retry";
  }

  const after = await readPath();

  if (after !== current && current !== "") await restoreCurrent(current, removed);

  return "ok";
}

export function useLivePlaylistSync(
  watch: PlaylistWatch | null | undefined,
  options?: LivePlaylistOptions,
): void {
  const onPlayingFileModified = options?.onPlayingFileModified;
  const queryClient = useQueryClient();
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);
  const videoExtensions = useCell(settingsAtoms.videoExtensions);
  const scanThreads = useCell(settingsAtoms.scanThreads);
  const [armed, setArmed] = useState<boolean>(true);
  const watchRef = useRef<PlaylistWatch | null | undefined>(watch);
  const busyRef = useRef<boolean>(false);
  const desiredRef = useRef<string[] | null>(null);
  const failsRef = useRef<number>(0);
  const stableRef = useRef<boolean>(false);

  useEffect(() => {
    if (watchRef.current === watch) return;
    watchRef.current = watch;
    desiredRef.current = null;
    failsRef.current = 0;
    setArmed(true);
  }, [watch]);

  const trackExts = useMemo<Set<string>>(
    () => new Set([...audioExtensions, ...subtitleExtensions]),
    [audioExtensions, subtitleExtensions],
  );

  const syncDesired = useCallback<(desired: string[] | null) => Promise<void>>(
    async (desired: string[] | null): Promise<void> => {
      if (!watch || desired === null) {
        setArmed(false);

        return;
      }

      if (desiredRef.current && sameList(desiredRef.current, desired)) return;

      if (busyRef.current) return;
      busyRef.current = true;
      const [outcome, reconcileError] = await attempt(
        reconcile(desired, watch.anchor, desiredRef.current),
      );
      busyRef.current = false;

      if (reconcileError !== null) throw reconcileError;

      if (outcome === "retry") return;
      desiredRef.current = desired;

      if (outcome === "stale") setArmed(false);
    },
    [watch],
  );

  const checkTorrent = useCallback<() => Promise<void>>(async (): Promise<void> => {
    if (!watch || watch.kind !== "torrent") return;
    const [files, error] = await attempt(torrentApi.runningTorrentFiles(watch.torrentId));

    if (error || !files) {
      failsRef.current += 1;

      if (failsRef.current >= LIVE_TORR_FAIL_LIMIT) setArmed(false);
      else reportBackgroundError("livePlaylist.poll", error ?? new Error("empty torrent files"));

      return;
    }

    failsRef.current = 0;
    stableRef.current = files.every((file) => file.completed);
    const extras =
      queryClient.getQueryData<readonly { fullPath: string }[]>(
        queryKeys.extraFiles(watch.saveDir),
      ) ?? [];
    const playlist = buildTorrPlaylist(
      files,
      watch.saveDir,
      watch.anchor,
      trackExts,
      extras.map((entry) => entry.fullPath),
    );
    await syncDesired(playlist ? playlist.files : null);
  }, [watch, trackExts, syncDesired, queryClient]);

  const isTorrentWatch = !!watch && watch.kind === "torrent";

  useEffect(() => {
    if (!isTorrentWatch || !armed) return;
    ignore(checkTorrent());
    const { cancel } = createInterval(() => {
      ignore(checkTorrent());
    }, LIVE_TORRENT_POLL_MS);

    return cancel;
  }, [isTorrentWatch, armed, checkTorrent]);

  useFolderChanged(
    (payload) => {
      if (!watch || !armed || watch.kind !== "folder") return;
      const hit = payload.roots.some((dir) => isSameOrInside(dir, watch.root));

      if (!hit) return;

      if (!touchesExtensions(payload.changes, videoExtensions)) return;
      const playing = playbackAtoms.path.get();
      const playingModified =
        !!playing &&
        payload.changes.some(
          (change) => change.kind === "modified" && samePath(change.path, playing),
        );
      ignore(
        (async () => {
          const [entries, error] = await attempt(
            folderScanBus().fullScan({
              root: watch.root,
              extensions: videoExtensions,
              threads: scanThreads,
            }),
          );

          if (error || !entries) {
            reportBackgroundError("livePlaylist.scan", error ?? new Error("empty folder scan"));

            return;
          }

          await syncDesired(desiredFolderPlaylist(entries, watch.root, watch.anchor));

          const condition =
            playingModified &&
            watchRef.current === watch &&
            samePath(playing, playbackAtoms.path.get());

          if (condition) {
            onPlayingFileModified?.();
          }
        })(),
      );
    },
    { enabled: !!watch && armed && watch.kind === "folder", errorTag: "livePlaylist" },
  );

  useFolderChanged(
    (payload) => {
      if (!watch || !armed || watch.kind !== "torrent") return;
      const hit = payload.changes.some((change) => isSameOrInside(watch.saveDir, change.path));

      if (!hit) return;

      if (!touchesExtensions(payload.changes, videoExtensions)) return;
      const playing = playbackAtoms.path.get();
      const playingModified =
        !!playing &&
        stableRef.current &&
        payload.changes.some(
          (change) => change.kind === "modified" && samePath(change.path, playing),
        );
      ignore(
        (async () => {
          await queryClient.refetchQueries({ queryKey: queryKeys.extraFiles(watch.saveDir) });
          await checkTorrent();

          const condition2 =
            playingModified &&
            watchRef.current === watch &&
            samePath(playing, playbackAtoms.path.get());

          if (condition2) {
            onPlayingFileModified?.();
          }
        })(),
      );
    },
    { enabled: !!watch && armed && watch.kind === "torrent", errorTag: "livePlaylist" },
  );
}
