import Slider from "@/components/ui/range.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const handlePatchSettings: (v: number) => void = (v) => patchSettings({ modalBackdropOpacity: v });

export function BackdropSlider() {
  const value = useCell(settingsAtoms.modalBackdropOpacity);
  const { t } = useI18n();

  return (
    <div className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-0.5">
      <span className="windows95-text text-text flex items-center text-xs font-bold">
        {t("settings.theme.backdrop")}
      </span>
      <Slider min={0} max={100} step={5} value={value} onChange={handlePatchSettings} suffix="%" />
    </div>
  );
}
