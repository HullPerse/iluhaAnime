import type { Dispatch, SetStateAction } from "react";

export interface PlayerFocusOptions {
  playlistOpen: boolean;
  playlistFocus: number | null;
  setPlaylistFocus: Dispatch<SetStateAction<number | null>>;
  onPlayIndex: (index: number) => Promise<void>;
}

export interface PlayerFocusHandlers {
  onPlaylistFocus: (delta: number) => void;
  onPlaylistActivate: () => void;
}
