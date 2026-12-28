import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

import { SectionResetButton } from "@/routes/components/settings/reset.settings";

const handlePatchSettings: (value: "off" | "on") => void = (value) =>
  patchSettings({ vimMode: value === "on" });

export function KeyboardSettings() {
  const vimMode = useCell(settingsAtoms.vimMode);
  const { t } = useI18n();

  return (
    <section className="ui-panel" data-find-section="general.keyboard">
      <div className="ui-titlebar group flex items-center justify-between gap-1">
        <span className="text-title-text font-bold">{t("settings.keyboard")}</span>
        <SectionResetButton sectionId="general.keyboard" />
      </div>
      <div className="flex flex-col gap-1 p-2">
        <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
          <span className="windows95-text text-text flex items-center text-xs font-bold">
            {t("settings.vim.mode")}
          </span>
          <div className="group flex min-w-0 flex-col gap-0.5">
            <span className="text-hint text-xs">{t("settings.vim.mode.hint")}</span>
            <div className="flex items-center gap-1">
              <Select
                value={vimMode ? "on" : "off"}
                onChange={handlePatchSettings}
                options={[
                  { value: "off", label: t("common.off") },
                  { value: "on", label: t("common.on") },
                ]}
                className="w-32"
                label={t("settings.vim.mode")}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
