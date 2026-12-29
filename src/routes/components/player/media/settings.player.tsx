import { PLAYER_MODES } from "@/config/settings/modes.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useSettingsPanel } from "@/hooks/player/settings/panel.hook";
import { playerSettingsOptions } from "@/lib/player/settings/options.utils";
import type {
  EndOfFileMode,
  HwdecMode,
  PlayerProfileId,
  PlayerSettings,
  SeekMode,
} from "@/types/player/video.player";

import { AudioSettings } from "@/routes/components/player/media/settings/audio.settings";
import { ChaptersSettings } from "@/routes/components/player/media/settings/chapters.settings";
import { ImageSettings } from "@/routes/components/player/media/settings/image.settings";
import { PlaybackSettings } from "@/routes/components/player/media/settings/playback.settings";
import { ResetSettingsButton } from "@/routes/components/player/media/settings/reset.settings";
import { ScreenSettings } from "@/routes/components/player/media/settings/screen.settings";
import { SubtitleSettings } from "@/routes/components/player/media/settings/subtitles.settings";
import PlayerSettingsTabs from "@/routes/components/player/media/settings/tabs.settings";

function SettingsPanel({
  settings,
  hwdec,
  seekMode,
  eofMode,
  autoHide,
  profile,
  streaming,
  onPatchSettings,
  onHwdec,
  onSeekMode,
  onEofMode,
  onAutoHide,
  onProfile,
}: {
  settings: PlayerSettings;
  hwdec: HwdecMode;
  seekMode: SeekMode;
  eofMode: EndOfFileMode;
  autoHide: boolean;
  profile: PlayerProfileId;
  streaming: boolean;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
  onHwdec: (mode: HwdecMode) => void;
  onSeekMode: (mode: SeekMode) => void;
  onEofMode: (mode: EndOfFileMode) => void;
  onAutoHide: (autoHide: boolean) => void;
  onProfile: (profile: PlayerProfileId) => void;
}) {
  const { t } = useI18n();
  const options = playerSettingsOptions(t);
  const modeDef = PLAYER_MODES[settings.playerMode];
  const panel = useSettingsPanel({
    t,
    onPatchSettings,
    onHwdec,
    onSeekMode,
    onEofMode,
    onProfile,
  });

  return (
    <div className="flex w-full flex-col gap-2">
      <PlayerSettingsTabs
        tab={panel.tab}
        setTab={panel.setTab}
        handleTabKeyDown={panel.handleTabKeyDown}
        t={t}
      />
      <div
        role="tabpanel"
        id="player-settings-panel"
        aria-labelledby={`player-settings-tab-${panel.tab}`}
        className="flex flex-col gap-2"
      >
        {panel.tab === "screen" && (
          <ScreenSettings
            settings={settings}
            handlePatchSettings={panel.handlePatchSettings}
            modeOptions={options.modeOptions}
            handleChange={panel.handleChange}
            cabinetOptions={options.cabinetOptions}
            handleSelectChange={panel.handleSelectChange}
            modeDef={modeDef}
            curvatureOptions={options.curvatureOptions}
            onPatchSettings={onPatchSettings}
          />
        )}
        {panel.tab === "playback" && (
          <>
            <PlaybackSettings
              hwdec={hwdec}
              hwdecOptions={options.hwdecOptions}
              handleHwdec={panel.handleHwdec}
              seekMode={seekMode}
              seekOptions={options.seekOptions}
              handleSeekMode={panel.handleSeekMode}
              eofMode={eofMode}
              eofOptions={options.eofOptions}
              handleEofMode={panel.handleEofMode}
              settings={settings}
              handleCheckboxChange={panel.handleCheckboxChange}
              streaming={streaming}
              onPatchSettings={onPatchSettings}
              handleformat={panel.handleformat}
              autoHide={autoHide}
              onAutoHide={onAutoHide}
              profile={profile}
              profileOptions={options.profileOptions}
              handleProfile={panel.handleProfile}
            />
            <ChaptersSettings
              streaming={streaming}
              settings={settings}
              onPatchSettings={onPatchSettings}
              handleT={panel.handleT}
            />
          </>
        )}
        {panel.tab === "sound" && (
          <>
            <AudioSettings
              streaming={streaming}
              settings={settings}
              onPatchSettings={onPatchSettings}
              languageOptions={options.languageOptions}
            />
            <SubtitleSettings
              streaming={streaming}
              settings={settings}
              languageOptions={options.languageOptions}
              onPatchSettings={onPatchSettings}
              fontOptions={options.fontOptions}
            />
          </>
        )}
        {panel.tab === "image" && (
          <ImageSettings
            settings={settings}
            onPatchSettings={onPatchSettings}
            primOptions={options.primOptions}
            trcOptions={options.trcOptions}
            tonemapOptions={options.tonemapOptions}
          />
        )}
      </div>
      <div className="border-muted border-t-2 pt-2">
        <ResetSettingsButton handleClick={panel.handleClick} />
      </div>
    </div>
  );
}

export default SettingsPanel;
