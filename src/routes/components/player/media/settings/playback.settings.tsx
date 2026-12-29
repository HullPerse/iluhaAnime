import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { MAX_FADE_SECONDS } from "@/lib/player/fade.utils";
import type { PlaybackSettingsProps } from "@/types/ui/player/settings";

import PlayerSlider from "@/routes/components/player/media/slider.player";
import { Row } from "@/routes/components/player/media/settings/row.settings";

export function PlaybackSettings({
  hwdec,
  hwdecOptions,
  handleHwdec,
  seekMode,
  seekOptions,
  handleSeekMode,
  eofMode,
  eofOptions,
  handleEofMode,
  settings,
  handleCheckboxChange,
  streaming,
  onPatchSettings,
  handleformat,
  autoHide,
  onAutoHide,
  profile,
  profileOptions,
  handleProfile,
}: PlaybackSettingsProps) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-1">
      <Row label={t("player.media.settings.hwdec")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.hwdec")}
          value={hwdec}
          options={hwdecOptions}
          onChange={handleHwdec}
        />
      </Row>
      <Row label={t("player.media.settings.seek")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.seek")}
          value={seekMode}
          options={seekOptions}
          onChange={handleSeekMode}
        />
      </Row>
      <Row label={t("player.media.settings.eof")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.eof")}
          value={eofMode}
          options={eofOptions}
          onChange={handleEofMode}
        />
      </Row>
      <Row label={t("player.media.settings.pause.next")}>
        <Checkbox
          checked={settings.pauseNextEpisode}
          onChange={handleCheckboxChange}
          aria-label={t("player.media.settings.pause.next")}
        />
      </Row>
      {streaming && (
        <Row label={t("player.media.settings.prefetch.next")}>
          <Checkbox
            checked={settings.prefetchNextStream}
            onChange={(prefetchNextStream) => onPatchSettings({ prefetchNextStream })}
            aria-label={t("player.media.settings.prefetch.next")}
          />
        </Row>
      )}
      <PlayerSlider
        label={t("player.media.settings.fade")}
        min={0}
        max={MAX_FADE_SECONDS}
        step={1}
        value={settings.fadeSeconds}
        format={handleformat}
        onChange={(fadeSeconds) => onPatchSettings({ fadeSeconds })}
      />
      <Row label={t("player.media.settings.autohide")}>
        <Checkbox
          checked={autoHide}
          onChange={onAutoHide}
          aria-label={t("player.media.settings.autohide")}
        />
      </Row>
      <Row label={t("player.media.settings.pause.click")}>
        <Checkbox
          checked={settings.pauseOnVideoClick}
          onChange={(pauseOnVideoClick) => onPatchSettings({ pauseOnVideoClick })}
          aria-label={t("player.media.settings.pause.click")}
        />
      </Row>
      {!streaming && (
        <Row label={t("player.media.settings.profile")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.profile")}
            value={profile}
            options={profileOptions}
            onChange={handleProfile}
          />
        </Row>
      )}
    </div>
  );
}
