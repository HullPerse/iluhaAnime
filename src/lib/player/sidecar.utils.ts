import type { SidecarTrack } from "@/types/player/sidecar";
import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { SidecarTracksSchema } from "@/schemas/file.index.schema";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isString } from "@hullperse/hp_utils/is";
import { fileNameFromPath, mediaFileExtension } from "@hullperse/hp_utils/media/parse";
import { addExternalAudioAuto, addExtSubAuto } from "@/lib/player/playback.utils";
import { playbackAtoms } from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";

function normalizePath(path: string): string {
  return path.replaceAll("\\", "/").toLowerCase();
}

export async function loadSidecarTracks(
  videoPath: string,
  isCurrent: () => boolean = () => playbackAtoms.path.get() === videoPath,
): Promise<string | undefined> {
  if (!settingsAtoms.autoLoadSidecarTracks.get()) return;

  if (!mediaFileExtension(fileNameFromPath(videoPath))) return;

  const [tracks, error] = await attempt(
    invokeValidated<SidecarTrack[]>("scan_sidecar_tracks", SidecarTracksSchema, {
      path: videoPath,
      audioExtensions: settingsAtoms.audioExtensions.get(),
      subtitleExtensions: settingsAtoms.subtitleExtensions.get(),
      subfolders: settingsAtoms.sidecarScanSubfolders.get(),
    }),
  );

  if (error) {
    reportBackgroundError("player.sidecar.scan", error);

    return;
  }

  if (!isCurrent()) return;

  const loaded = new Set(
    playbackAtoms.tracks
      .get()
      .map((track) => track["external-filename"])
      .filter(isString)
      .map(normalizePath),
  );
  let firstSubtitle: string | undefined;

  for (const track of tracks) {
    if (!isCurrent()) return;
    const key = normalizePath(track.path);

    if (!loaded.has(key)) {
      const [, addError] = await attempt(
        track.kind === "sub"
          ? addExtSubAuto(track.path, videoPath)
          : addExternalAudioAuto(track.path, videoPath),
      );

      if (addError) {
        reportBackgroundError("player.sidecar.add", addError);
        continue;
      }

      loaded.add(key);
    }

    if (track.kind === "sub") firstSubtitle ??= track.path;
  }

  return firstSubtitle;
}
