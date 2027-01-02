import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { PlaybackSettingsProps } from "@/types/ui/player/settings";

import { Row } from "@/routes/components/player/media/settings/row.settings";

export function PlaybackSettings({
  hwdec,
  hwdecOptions,
  handleHwdec,
  seekMode,
  seekOptions,
  handleSeekMode,
  settings,
  handleCheckboxChange,
  onPatchSettings,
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
      <Row label={t("player.media.settings.pause.next")}>
        <Checkbox
          checked={settings.pauseNextEpisode}
          onChange={handleCheckboxChange}
          aria-label={t("player.media.settings.pause.next")}
        />
      </Row>
      <Row label={t("player.media.settings.prefetch.next")}>
        <Checkbox
          checked={settings.prefetchNextStream}
          onChange={(prefetchNextStream) => onPatchSettings({ prefetchNextStream })}
          aria-label={t("player.media.settings.prefetch.next")}
        />
      </Row>
      <Row label={t("player.media.settings.pause.click")}>
        <Checkbox
          checked={settings.pauseOnVideoClick}
          onChange={(pauseOnVideoClick) => onPatchSettings({ pauseOnVideoClick })}
          aria-label={t("player.media.settings.pause.click")}
        />
      </Row>
    </div>
  );
}
