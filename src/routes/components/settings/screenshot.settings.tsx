import type { ChangeEvent } from "react";
import type { ScreenshotFormat } from "@/types/core/screenshot";
import { useCallback } from "react";
import { Checkbox } from "@/components/ui/checkbox.component";
import { Input } from "@/components/ui/input.component";
import Select from "@/components/ui/select.component";
import { SCREENSHOT_FORMATS, SCREENSHOT_FORMAT_LABELS } from "@/config/graphics/screenshot.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

import { SectionResetButton } from "@/routes/components/settings/reset.settings";

const handlePatchSettings: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void = (e) =>
  patchSettings({ screenshotDir: e.target.value || null });
const handleChange: (value: ScreenshotFormat) => void = (value) =>
  patchSettings({ screenshotFormat: value });

function ScreenshotSettings() {
  const screenshotDir = useCell(settingsAtoms.screenshotDir);
  const screenshotFormat = useCell(settingsAtoms.screenshotFormat);
  const screenshotOpenFolder = useCell(settingsAtoms.screenshotOpenFolder);
  const { t } = useI18n();

  const handleCheckboxChange = useCallback<() => void>(
    () => patchSettings({ screenshotOpenFolder: !screenshotOpenFolder }),
    [screenshotOpenFolder],
  );

  return (
    <section className="ui-panel" data-find-section="general.screenshot">
      <div className="ui-titlebar group flex items-center justify-between gap-1">
        <span className="text-title-text font-bold">{t("settings.screenshot")}</span>
        <SectionResetButton sectionId="general.screenshot" />
      </div>
      <div className="flex flex-col gap-1 p-2">
        <label className="group windows95-text text-text flex items-center gap-2 text-xs select-none">
          <span className="w-40 shrink-0 font-bold">{t("settings.screenshot.folder")}</span>
          <Input value={screenshotDir ?? ""} onChange={handlePatchSettings} className="flex-1" />
        </label>
        <label className="group windows95-text text-text flex items-center gap-2 text-xs select-none">
          <span className="w-40 shrink-0 font-bold">{t("settings.screenshot.format")}</span>
          <Select
            value={screenshotFormat}
            onChange={handleChange}
            options={SCREENSHOT_FORMATS.map((f) => ({
              value: f,
              label: t(SCREENSHOT_FORMAT_LABELS[f]),
            }))}
            className="h-6 flex-1"
          />
        </label>
        <label className="group windows95-text text-text flex items-center gap-2 text-xs select-none">
          <span className="w-40 shrink-0 font-bold">{t("settings.screenshot.open.folder")}</span>
          <Checkbox checked={screenshotOpenFolder} onChange={handleCheckboxChange} />
          <span>{t("settings.screenshot.open.folder")}</span>
        </label>
      </div>
    </section>
  );
}

export default ScreenshotSettings;
