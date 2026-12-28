import type { PlaylistChange, PlaylistState } from "@/types/player/playlist";

export function applyPlaylistChange(state: PlaylistState, change: PlaylistChange): PlaylistState {
  if (change.kind === "remove") {
    const entries = state.entries.filter((entry) => entry.index !== change.index);

    return entries.length === state.entries.length ? state : { entries };
  }

  const from = state.entries.findIndex((entry) => entry.index === change.from);
  const to = state.entries.findIndex((entry) => entry.index === change.to);

  if (from === -1 || to === -1 || from === to) return state;
  const entries = [...state.entries];
  const [moved] = entries.splice(from, 1);

  if (!moved) return state;
  entries.splice(to, 0, moved);

  return { entries };
}
