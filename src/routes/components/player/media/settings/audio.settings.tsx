import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { AudioSettingsProps } from "@/types/ui/player/settings";

import AudioDevice from "@/routes/components/player/media/audio.device.player";
import { Row } from "@/routes/components/player/media/settings/row.settings";
import { Section } from "@/routes/components/player/media/settings/section.settings";

export function AudioSettings({
  streaming,
  settings,
  onPatchSettings,
  languageOptions,
}: AudioSettingsProps) {
  const { t } = useI18n();

  return (
    <Section title={t("player.media.settings.audio")}>
      <AudioDevice
        value={settings.audioDevice}
        onChange={(audioDevice) => onPatchSettings({ audioDevice })}
      />
      {!streaming && (
        <Row label={t("player.media.settings.audioLanguage")}>
          <Select
            label={t("player.media.settings.audioLanguage")}
            value={settings.audioLanguage}
            options={
              languageOptions.some((option) => option.value === settings.audioLanguage)
                ? languageOptions
                : [
                    ...languageOptions,
                    { value: settings.audioLanguage, label: settings.audioLanguage },
                  ]
            }
            onChange={(value) => onPatchSettings({ audioLanguage: value })}
          />
        </Row>
      )}
      <Row label={t("player.media.settings.loudnorm")}>
        <Checkbox
          checked={settings.loudnorm}
          onChange={(value) => onPatchSettings({ loudnorm: value })}
          aria-label={t("player.media.settings.loudnorm")}
        />
      </Row>
    </Section>
  );
}
