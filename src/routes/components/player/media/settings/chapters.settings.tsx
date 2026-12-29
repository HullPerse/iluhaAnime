import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { MAX_CHAPTER_OFFSET } from "@/lib/core/player/chapter.utils";
import type { ChaptersSettingsProps } from "@/types/ui/player/settings";

import PlayerSlider from "@/routes/components/player/media/slider.player";
import { Row } from "@/routes/components/player/media/settings/row.settings";
import { Section } from "@/routes/components/player/media/settings/section.settings";

export function ChaptersSettings({
  streaming,
  settings,
  onPatchSettings,
  handleT,
}: ChaptersSettingsProps) {
  const { t } = useI18n();

  return (
    <Section title={t("player.media.settings.chapters")}>
      {!streaming && (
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
      )}
      {!streaming && (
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
      )}
      <PlayerSlider
        label={t("player.media.settings.chapter.offset")}
        min={-MAX_CHAPTER_OFFSET}
        max={MAX_CHAPTER_OFFSET}
        step={1}
        value={settings.chapterOffset}
        format={handleT}
        onChange={(chapterOffset) => onPatchSettings({ chapterOffset })}
      />
    </Section>
  );
}
