import { ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";
import { EffectsCheckbox } from "@/routes/components/settings/theme/effects.theme";

function AnimationSection({
  t,
  showAdvancedAnimation,
  handleButtonClick,
}: {
  t: ReturnType<typeof useI18n>["t"];
  showAdvancedAnimation: boolean;
  handleButtonClick: () => void;
}) {
  return (
    <section className="ui-panel" data-find-section="theme.animation">
      <div className="ui-titlebar group flex items-center justify-between gap-1">
        <span className="text-title-text font-bold">{t("settings.theme.animation")}</span>
        <SectionResetButton sectionId="theme.animation" />
      </div>
      <div className="flex flex-col gap-1 p-2">
        <EffectsCheckbox label={t("settings.theme.modal.animation")} field="modalAnimation" />
        <EffectsCheckbox
          label={t("settings.theme.modal.close.outside")}
          field="modalCloseOnOutsideClick"
        />
        <EffectsCheckbox label={t("settings.theme.animation")} field="enableAnimations" />
        {showAdvancedAnimation && (
          <>
            <EffectsCheckbox
              label={t("settings.theme.animated.counters")}
              field="animateCounters"
            />
            <EffectsCheckbox label={t("settings.theme.animate.toasts")} field="animateToasts" />
            <EffectsCheckbox label={t("settings.theme.animate.sections")} field="animateSections" />
            <EffectsCheckbox
              label={t("settings.theme.animate.modal.content")}
              field="animateModalContent"
            />
            <EffectsCheckbox label={t("settings.theme.animate.osd")} field="animateOsd" />
            <EffectsCheckbox
              label={t("settings.theme.animate.result.lists")}
              field="animateResultLists"
            />
            <EffectsCheckbox
              label={t("settings.theme.animate.tab.switch")}
              field="animateTabSwitch"
            />
          </>
        )}
        <Button
          variant="ghost"
          className="w-fit text-xs"
          aria-expanded={showAdvancedAnimation}
          onClick={handleButtonClick}
        >
          {showAdvancedAnimation ? (
            <ChevronUp className="size-3" />
          ) : (
            <ChevronDown className="size-3" />
          )}
          <span className="ml-0.5">{t("settings.group.advanced")}</span>
        </Button>
      </div>
    </section>
  );
}

export default AnimationSection;
