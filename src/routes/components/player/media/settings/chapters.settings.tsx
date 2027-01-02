import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { ChaptersSettingsProps } from "@/types/ui/player/settings";

import { Row } from "@/routes/components/player/media/settings/row.settings";
import { Section } from "@/routes/components/player/media/settings/section.settings";

export function ChaptersSettings({ settings, onPatchSettings }: ChaptersSettingsProps) {
  const { t } = useI18n();

  return (
    <Section title={t("player.media.settings.chapters")}>
      <Row label={t("player.media.settings.sectionDetection")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.sectionDetection")}
          value={settings.sectionDetection}
          options={[
            { value: "off", label: t("player.media.settings.sectionDetection.off") },
            { value: "missing", label: t("player.media.settings.sectionDetection.missing") },
            { value: "prefer", label: t("player.media.settings.sectionDetection.prefer") },
          ]}
          onChange={(sectionDetection) =>
            onPatchSettings({
              sectionDetection: sectionDetection,
            })
          }
        />
      </Row>
      <Row label={t("player.media.settings.sectionFilter")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.sectionFilter")}
          value={settings.sectionFilter}
          options={[
            { value: "off", label: t("player.media.settings.sectionFilter.off") },
            { value: "percent", label: t("player.media.settings.sectionFilter.percent") },
            { value: "on", label: t("player.media.settings.sectionFilter.on") },
          ]}
          onChange={(sectionFilter) =>
            onPatchSettings({
              sectionFilter: sectionFilter,
            })
          }
        />
      </Row>
    </Section>
  );
}
