import { useI18n } from "@/hooks/i18n.hook";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";
import ExperimentalFields from "@/routes/components/settings/theme/experimental/fields.theme";
import ExperimentalWindow from "@/routes/components/settings/theme/experimental/window.theme";
import type { SettingsData } from "@/types/store/settings";
import type { SearchType } from "@/types/search/search";

function ExperimentalSection({
  t,
  searchType,
  playerType,
  readerSettingsStyle,
  animeDetailWidth,
  windowEffect,
  tintValue,
  windowTintOpacity,
  tintTooThin,
  currentTheme,
}: {
  t: ReturnType<typeof useI18n>["t"];
  searchType: SearchType;
  playerType: "default" | "modern";
  readerSettingsStyle: "modern" | "standard";
  animeDetailWidth: "default" | "wide";
  windowEffect: SettingsData["windowEffect"];
  tintValue: number;
  windowTintOpacity: number | null;
  tintTooThin: boolean;
  currentTheme: string;
}) {
  return (
    <section className="ui-panel" data-find-section="theme.experimental">
      <div className="ui-titlebar group flex items-center justify-between gap-1">
        <span className="text-title-text font-bold">{t("settings.theme.experimental")}</span>
        <SectionResetButton sectionId="theme.experimental" />
      </div>

      <div className="flex flex-col gap-1 p-2">
        <ExperimentalFields
          t={t}
          searchType={searchType}
          playerType={playerType}
          readerSettingsStyle={readerSettingsStyle}
          animeDetailWidth={animeDetailWidth}
        />
        <ExperimentalWindow
          t={t}
          windowEffect={windowEffect}
          tintValue={tintValue}
          windowTintOpacity={windowTintOpacity}
          tintTooThin={tintTooThin}
          currentTheme={currentTheme}
        />
      </div>
    </section>
  );
}

export default ExperimentalSection;
