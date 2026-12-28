import type { PlayerTrackChange, PlayerTracksState } from "@/types/player/tracks";
import type { MpvTrack, TrackSeed } from "@/types/player/video.player";

export function normalizeTrackSeed(seed: TrackSeed): TrackSeed | null {
  const empty =
    seed.audioTrack === undefined &&
    seed.audioTrackKey === undefined &&
    seed.subtitleTrack === undefined &&
    seed.subtitleTrackKey === undefined;

  return empty ? null : { ...seed };
}

export function applyTrackChange(
  tracks: MpvTrack[],
  seed: TrackSeed | null,
  change: PlayerTrackChange,
): { tracks: MpvTrack[]; seed: TrackSeed | null } {
  const nextSeed: TrackSeed = { ...(seed ?? {}) };

  if (change.kind === "audio") {
    nextSeed.audioTrack = change.id === "no" ? undefined : change.id;
    nextSeed.audioTrackKey = change.id === "no" ? undefined : change.identity;
  } else {
    nextSeed.subtitleTrack = change.id;
    nextSeed.subtitleTrackKey = change.id === "no" ? undefined : change.identity;
  }

  const nextTracks = tracks.map((track) =>
    track.type === change.kind
      ? { ...track, selected: change.id === "no" ? false : track.id === change.id }
      : track,
  );

  return { tracks: nextTracks, seed: normalizeTrackSeed(nextSeed) };
}

export function applyTrackSelection(
  state: PlayerTracksState,
  change: PlayerTrackChange,
): PlayerTracksState {
  const changed = applyTrackChange(state.tracks, state.seed, change);

  return { ...state, tracks: changed.tracks, seed: changed.seed };
}

export function mergeTrackSelections(
  currentTracks: MpvTrack[],
  desiredTracks: MpvTrack[],
): MpvTrack[] {
  let changed = false;
  const tracks = currentTracks.map((track) => {
    const desired = desiredTracks.find(
      (candidate) => candidate.type === track.type && candidate.id === track.id,
    );

    if (!desired || desired.selected === track.selected) return track;
    changed = true;

    return { ...track, selected: desired.selected };
  });

  return changed ? tracks : currentTracks;
}
