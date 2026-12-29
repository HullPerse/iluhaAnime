import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { SubtitleSettingsProps } from "@/types/ui/player/settings";

import PlayerSlider from "@/routes/components/player/media/slider.player";
import { ColorInput } from "@/routes/components/player/media/settings/color.input.settings";
import { Row } from "@/routes/components/player/media/settings/row.settings";
import { Section } from "@/routes/components/player/media/settings/section.settings";

export function SubtitleSettings({
  streaming,
  settings,
  onPatchSettings,
  languageOptions,
  fontOptions,
}: SubtitleSettingsProps) {
  const { t } = useI18n();

  return (
    <Section title={t("player.media.settings.subtitles")}>
      {!streaming && (
        <Row label={t("player.media.settings.subtitleLanguage")}>
          <Select
            label={t("player.media.settings.subtitleLanguage")}
            value={settings.subtitleLanguage}
            options={
              languageOptions.some((option) => option.value === settings.subtitleLanguage)
                ? languageOptions
                : [
                    ...languageOptions,
                    { value: settings.subtitleLanguage, label: settings.subtitleLanguage },
                  ]
            }
            onChange={(value) => onPatchSettings({ subtitleLanguage: value })}
          />
        </Row>
      )}
      <PlayerSlider
        label={t("player.media.subtitles.size")}
        min={10}
        max={48}
        step={1}
        value={settings.subFontSize}
        format={(value) => `${value}px`}
        onChange={(value) => onPatchSettings({ subFontSize: value })}
      />
      <Row label={t("player.media.subtitles.font")}>
        <Select
          className="flex-1"
          label={t("player.media.subtitles.font")}
          value={settings.subFontFamily}
          options={fontOptions}
          onChange={(value) => onPatchSettings({ subFontFamily: value })}
        />
      </Row>
      <Row label={t("player.media.subtitles.color")}>
        <ColorInput
          value={settings.subColor}
          label={t("player.media.subtitles.color")}
          onChange={(value) => onPatchSettings({ subColor: value })}
        />
      </Row>
      <Row label={t("player.media.subtitles.background")}>
        <ColorInput
          value={settings.subBgColor}
          label={t("player.media.subtitles.background")}
          onChange={(value) => onPatchSettings({ subBgColor: value })}
        />
      </Row>
      <PlayerSlider
        label={t("player.media.subtitles.background.opacity")}
        min={0}
        max={100}
        step={1}
        value={settings.subBgOpacity}
        format={(value) => `${Math.round(value)}%`}
        onChange={(value) => onPatchSettings({ subBgOpacity: value })}
      />
    </Section>
  );
}
