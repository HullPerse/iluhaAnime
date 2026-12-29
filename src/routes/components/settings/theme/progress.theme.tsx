import Combobox from "@/components/ui/combobox.component";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";
import { BackdropSlider } from "@/routes/components/settings/theme/backdrop.theme";
import { EffectsCheckbox } from "@/routes/components/settings/theme/effects.theme";
import { FontSelector } from "@/routes/components/settings/theme/font.theme";

function ThemeProgressSection({
  t,
  progressStyle,
  cardEffects,
  importError,
}: {
  t: ReturnType<typeof useI18n>["t"];
  progressStyle: "blocks" | "solid";
  cardEffects: "full" | "off" | "subtle";
  importError: string;
}) {
  return (
    <>
      <section className="ui-panel" data-find-section="theme.progress">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.progress.style")}</span>
          <SectionResetButton sectionId="theme.progress" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text text-xs font-bold">
              {t("settings.progress.style")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <Combobox
                value={progressStyle}
                onChange={(value) => patchSettings({ progressStyle: value })}
                options={[
                  { value: "blocks", label: t("settings.progress.style.blocks") },
                  { value: "solid", label: t("settings.progress.style.solid") },
                ]}
                className="max-w-xs"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="ui-panel" data-find-section="theme.font">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.font.title")}</span>
          <SectionResetButton sectionId="theme.font" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <FontSelector />
        </div>
      </section>

      <section className="ui-panel" data-find-section="theme.effects">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.theme.effects")}</span>
          <SectionResetButton sectionId="theme.effects" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <EffectsCheckbox label={t("settings.theme.3d.borders")} field="enable3dBorders" />
          <EffectsCheckbox label={t("settings.theme.button.press")} field="buttonPressEffect" />
          <EffectsCheckbox label={t("settings.theme.scrollbar")} field="customScrollbar" />
          <EffectsCheckbox label={t("settings.theme.effects.cards.fill")} field="cardImageFill" />
          <EffectsCheckbox label={t("settings.theme.effects.scrollFade")} field="scrollFade" />
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text text-xs font-bold">
              {t("settings.theme.effects.cards")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <Combobox
                value={cardEffects}
                onChange={(value) => patchSettings({ cardEffects: value })}
                options={[
                  { value: "full", label: t("settings.theme.effects.cards.full") },
                  { value: "subtle", label: t("settings.theme.effects.cards.subtle") },
                  { value: "off", label: t("settings.theme.effects.cards.off") },
                ]}
                className="max-w-xs"
              />
            </div>
          </div>
          <BackdropSlider />

          {importError && <span className="text-destructive">{importError}</span>}
        </div>
      </section>
    </>
  );
}

export default ThemeProgressSection;
