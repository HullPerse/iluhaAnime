import { Button } from "@/components/ui/button.component";
import Combobox from "@/components/ui/combobox.component";
import Slider from "@/components/ui/range.component";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";
import { EffectsCheckbox } from "@/routes/components/settings/theme/effects.theme";
import type { SettingsData } from "@/types/store/settings";

const TINT_SLIDER_MIN = 0.5;

const handleSliderChange: (value: number) => void = (value) =>
  patchSettings({ windowTintOpacity: value });

function ExperimentalWindow({
  t,
  windowEffect,
  tintValue,
  windowTintOpacity,
  tintTooThin,
  currentTheme,
}: {
  t: ReturnType<typeof useI18n>["t"];
  windowEffect: SettingsData["windowEffect"];
  tintValue: number;
  windowTintOpacity: number | null;
  tintTooThin: boolean;
  currentTheme: string;
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-x-3 gap-y-0.5 min-[560px]:grid-cols-[140px_1fr]">
        <span className="windows95-text text-text flex items-center text-xs font-bold">
          {t("settings.theme.experimental.effect")}
        </span>
        <div className="group flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-1">
            <Combobox
              value={windowEffect}
              onChange={(value) => patchSettings({ windowEffect: value })}
              label={t("settings.theme.experimental.effect")}
              options={[
                { value: "none", label: t("settings.theme.experimental.effect.none") },
                {
                  value: "acrylic",
                  label: t("settings.theme.experimental.effect.acrylic"),
                },
                { value: "mica", label: t("settings.theme.experimental.effect.mica") },
                { value: "tabbed", label: t("settings.theme.experimental.effect.tabbed") },
              ]}
              className="max-w-xs"
            />
          </div>
          <span className="text-hint text-xs">{t("settings.theme.experimental.effect.hint")}</span>
        </div>

        <span className="windows95-text text-text flex items-center text-xs font-bold">
          {t("settings.theme.experimental.effect.opacity")}
        </span>
        <div className="group flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <Slider
                min={TINT_SLIDER_MIN}
                max={1}
                step={0.05}
                value={tintValue}
                onChange={handleSliderChange}
                suffix="%"
              />
            </div>
            <Button
              variant="link"
              disabled={windowTintOpacity === null}
              onClick={() => patchSettings({ windowTintOpacity: null })}
            >
              {t("settings.theme.experimental.effect.opacity.reset")}
            </Button>
          </div>
          {tintTooThin && (
            <span className="text-destructive text-xs">
              {t("settings.theme.experimental.effect.opacity.warn")}
            </span>
          )}
        </div>
      </div>
      <EffectsCheckbox
        label={t("settings.theme.experimental.corners")}
        field="roundedWindowCorners"
      />
      {currentTheme === "yorha" && (
        <EffectsCheckbox
          label={t("settings.theme.experimental.scanlines")}
          field="yorhaScanlinesEnabled"
        />
      )}
    </>
  );
}

export default ExperimentalWindow;
