import { useI18n } from "@/hooks/i18n.hook";
import { useSettingsPanel } from "@/hooks/player/settings/panel.hook";
import { playerSettingsOptions } from "@/lib/player/settings/options.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { patchPlayerSettings, playerAtoms, setHwdec, setSeekMode } from "@/store/player.store";

import { AudioSettings } from "@/routes/components/player/media/settings/audio.settings";
import { ChaptersSettings } from "@/routes/components/player/media/settings/chapters.settings";
import { ImageSettings } from "@/routes/components/player/media/settings/image.settings";
import { PlaybackSettings } from "@/routes/components/player/media/settings/playback.settings";
import { ResetSettingsButton } from "@/routes/components/player/media/settings/reset.settings";
import { SubtitleSettings } from "@/routes/components/player/media/settings/subtitles.settings";
import PlayerSettingsTabs from "@/routes/components/player/media/settings/tabs.settings";

function SettingsPanel() {
  const { t } = useI18n();
  const settings = useCell(playerAtoms.settings);
  const hwdec = useCell(playerAtoms.hwdec);
  const seekMode = useCell(playerAtoms.seekMode);
  const options = playerSettingsOptions(t);
  const panel = useSettingsPanel({ onPatchSettings: patchPlayerSettings });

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
        {panel.tab === "playback" && (
          <>
            <PlaybackSettings
              hwdec={hwdec}
              hwdecOptions={options.hwdecOptions}
              handleHwdec={setHwdec}
              seekMode={seekMode}
              seekOptions={options.seekOptions}
              handleSeekMode={setSeekMode}
              settings={settings}
              handleCheckboxChange={panel.handleCheckboxChange}
              onPatchSettings={patchPlayerSettings}
            />
            <ChaptersSettings settings={settings} onPatchSettings={patchPlayerSettings} />
          </>
        )}
        {panel.tab === "sound" && (
          <>
            <AudioSettings
              settings={settings}
              onPatchSettings={patchPlayerSettings}
              languageOptions={options.languageOptions}
            />
            <SubtitleSettings
              settings={settings}
              languageOptions={options.languageOptions}
              onPatchSettings={patchPlayerSettings}
              fontOptions={options.fontOptions}
            />
          </>
        )}
        {panel.tab === "image" && (
          <ImageSettings
            settings={settings}
            onPatchSettings={patchPlayerSettings}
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
