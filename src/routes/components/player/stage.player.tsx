import ContextMenu from "@/components/shared/context.menu.component";
import type { usePlayerModel } from "@/hooks/player/model.hook";
import { movePlaylistIndex, removePlaylistIndex } from "@/lib/player/playback.utils";
import { barClass, videoSectionClass } from "@/lib/player/player.chrome.utils";

import PlayerHeader from "@/routes/components/player/media/header.player";
import Keyboard from "@/routes/components/player/media/keyboard.player";
import PlayerSidePanel from "@/routes/components/player/side.player";
import { PlayerRuntime } from "@/routes/components/player/runtime.player";
import { PlayerViewport } from "@/routes/components/player/viewport.player";

const handleMove: (from: number, to: number) => Promise<void> = (from, to) =>
  movePlaylistIndex(from, to);
const handleRemove: (index: number) => Promise<void> = (index) => removePlaylistIndex(index);

export function PlayerStage({ player }: { player: ReturnType<typeof usePlayerModel> }) {
  const {
    state: { showModernMenu, menuOpen, setMenuOpen, playlistOpen, playlistFocus },
    env: {
      cinema,
      fullscreen,
      onFullscreenKey,
      stream,
      loadingFile,
      streamNext,
      chrome,
      immersive,
      barsHidden,
      toggleCinema,
    },
    playback: { title, close, onPlayIndex },
    input: { handleAction, handleWheel, handleSetPanel, handleIgnore },
    menu: { modernEntries },
  } = player;

  return (
    <>
      <Keyboard onAction={handleAction} onWheel={handleWheel} onFullscreenKey={onFullscreenKey} />
      <PlayerRuntime stream={stream} loadingFile={loadingFile} hasNext={streamNext.hasNext} />

      {chrome.showHeader && (
        <div className={barClass({ position: "top", immersive, hidden: barsHidden })}>
          <PlayerHeader
            title={title}
            cinema={cinema}
            fullscreen={fullscreen}
            onOpenSettings={handleSetPanel}
            onToggleCinema={toggleCinema}
            onToggleFullscreen={handleIgnore}
            onClose={close}
          />
        </div>
      )}

      <div className={videoSectionClass(immersive)}>
        <div className="flex h-full min-h-0 flex-row gap-1">
          {showModernMenu ? (
            <ContextMenu entries={modernEntries} open={menuOpen} onOpenChange={setMenuOpen}>
              <PlayerViewport player={player} />
            </ContextMenu>
          ) : (
            <PlayerViewport player={player} />
          )}

          {playlistOpen && (
            <PlayerSidePanel
              onMove={handleMove}
              onPlay={onPlayIndex}
              onRemove={handleRemove}
              focusedIndex={playlistFocus}
            />
          )}
        </div>
      </div>
    </>
  );
}
