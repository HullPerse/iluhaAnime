import ScreenshotModal from "@/components/shared/screenshot/modal.screenshot";
import { usePlayerModel } from "@/hooks/player/model.hook";
import { rootClass } from "@/lib/player/player.chrome.utils";
import { setAutoHide, setEofMode, setProfile, setSeekMode } from "@/store/player.store";

import { PlayerControlsBar } from "@/routes/components/player/controls/bar.player";
import { PlayerPanel } from "@/routes/components/player/media/panel.player";
import { PlayerStage } from "@/routes/components/player/stage.player";

function PlayerComponent() {
  const player = usePlayerModel();
  const { state, env, playback, interactions, input } = player;

  return (
    <div
      className={rootClass({
        hasFile: state.hasFile,
        failed: env.failed,
        cursorHidden: env.cursorHidden,
      })}
    >
      <PlayerStage player={player} />
      <PlayerControlsBar player={player} />
      <PlayerPanel
        panel={state.panel}
        settings={state.settings}
        hwdec={state.hwdec}
        seekMode={state.seekMode}
        eofMode={state.eofMode}
        autoHide={state.autoHide}
        profile={state.profile}
        streaming={env.stream !== null}
        onClose={input.handleClose}
        onPatchSettings={interactions.handlePatchSettings}
        onHwdec={playback.handleHwdec}
        onSeekMode={setSeekMode}
        onEofMode={setEofMode}
        onAutoHide={setAutoHide}
        onProfile={setProfile}
      />
      {playback.screenshot && (
        <ScreenshotModal capture={playback.screenshot} onClose={playback.closeScreenshot} />
      )}
    </div>
  );
}

export default PlayerComponent;
