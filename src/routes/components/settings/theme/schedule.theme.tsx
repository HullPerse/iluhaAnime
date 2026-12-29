import type { ChangeEvent } from "react";

import { Checkbox } from "@/components/ui/checkbox.component";
import Combobox from "@/components/ui/combobox.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";
import type { ThemeDefinition } from "@/types/graphics/theme";
import type { ThemeSchedule } from "@/types/ui/settings";

function ThemeScheduleSection({
  t,
  builtins,
  customThemes,
  themeSchedule,
  handlePatchSettings,
  handleChange,
  handleInputChange,
  handleComboboxChange,
}: {
  t: ReturnType<typeof useI18n>["t"];
  builtins: ThemeDefinition[];
  customThemes: ThemeDefinition[];
  themeSchedule: ThemeSchedule;
  handlePatchSettings: (v: boolean) => void;
  handleChange: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  handleInputChange: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  handleComboboxChange: (value: string) => void;
}) {
  return (
    <section className="ui-panel" data-find-section="theme.schedule">
      <div className="ui-titlebar group flex items-center justify-between gap-1">
        <span className="text-title-text font-bold">{t("settings.theme.schedule")}</span>
        <SectionResetButton sectionId="theme.schedule" />
      </div>
      <div className="flex flex-col gap-1 p-2">
        <label className="windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
          <Checkbox checked={themeSchedule.enabled} onChange={handlePatchSettings} />
          {t("settings.theme.schedule.enable")}
        </label>
        <label className="windows95-text text-text flex items-center gap-2">
          <span className="w-48">{t("settings.theme.schedule.day")}</span>
          <Input
            type="time"
            className="w-28"
            value={themeSchedule.dayStart}
            onChange={handleChange}
          />
          <span className="windows95-text text-text">-</span>
          <Input
            type="time"
            className="w-28"
            value={themeSchedule.nightStart}
            onChange={handleInputChange}
          />
        </label>
        <label className="windows95-text text-text flex items-center gap-2">
          <span className="w-48">{t("settings.theme.schedule.day.theme")}</span>
          <Combobox
            className="max-w-xs"
            value={themeSchedule.dayTheme}
            onChange={handleComboboxChange}
            options={[...builtins, ...customThemes].map((theme) => ({
              value: theme.name,
              label: theme.label,
            }))}
          />
        </label>
        <label className="windows95-text text-text flex items-center gap-2">
          <span className="w-48">{t("settings.theme.schedule.night.theme")}</span>
          <Combobox
            className="max-w-xs"
            value={themeSchedule.nightTheme}
            onChange={(value) =>
              patchSettings({ themeSchedule: { ...themeSchedule, nightTheme: value } })
            }
            options={[...builtins, ...customThemes].map((theme) => ({
              value: theme.name,
              label: theme.label,
            }))}
          />
        </label>
      </div>
    </section>
  );
}

export default ThemeScheduleSection;
