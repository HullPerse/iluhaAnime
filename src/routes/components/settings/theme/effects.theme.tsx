import { useCallback } from "react";
import { Checkbox } from "@/components/ui/checkbox.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import type { Cell } from "@/types/core/signal";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { SettingsData } from "@/types/store/settings";

import { SettingResetButton } from "@/routes/components/settings/reset.setting.settings";

export function EffectsCheckbox({ label, field }: { label: string; field: keyof SettingsData }) {
  const value = useCell(settingsAtoms[field] as Cell<boolean>);
  const { t } = useI18n();

  const handlePatchSettings = useCallback<(v: boolean) => void>(
    (v) => patchSettings({ [field]: v }),
    [field],
  );

  return (
    <div className="group grid grid-cols-[140px_1fr] gap-x-3 gap-y-0.5">
      <span className="windows95-text text-text flex items-center text-xs font-bold">{label}</span>
      <div className="flex items-center gap-1">
        <label className="windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
          <Checkbox checked={value} onChange={handlePatchSettings} />
          <span className="text-xs">{value ? t("common.on") : t("common.off")}</span>
        </label>
        <SettingResetButton field={field} label={label} />
      </div>
    </div>
  );
}
