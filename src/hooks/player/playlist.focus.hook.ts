import { useCallback } from "react";

import { movePlaylistFocus } from "@/lib/core/player/playlist.focus.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { playbackAtoms } from "@/store/player.store";
import type { PlayerFocusHandlers, PlayerFocusOptions } from "@/types/player/playlist.focus";

export function usePlaylistFocus(options: PlayerFocusOptions): PlayerFocusHandlers {
  const { playlistOpen, playlistFocus, setPlaylistFocus, onPlayIndex } = options;

  const handlePlaylistFocus = useCallback<(delta: number) => void>(
    (delta: number) => {
      if (!playlistOpen) return;
      setPlaylistFocus((previous) =>
        movePlaylistFocus(
          previous,
          playbackAtoms.playlistIndex.get(),
          playbackAtoms.playlistCount.get(),
          delta,
        ),
      );
    },
    [playlistOpen, setPlaylistFocus],
  );

  const handleActivate = useCallback<() => void>(() => {
    if (!playlistOpen) return;
    const count = playbackAtoms.playlistCount.get();
    const index = playlistFocus ?? playbackAtoms.playlistIndex.get();

    if (index < 0 || index >= count) return;
    ignore(onPlayIndex(index));
  }, [onPlayIndex, playlistFocus, playlistOpen]);

  return { onPlaylistFocus: handlePlaylistFocus, onPlaylistActivate: handleActivate };
}
