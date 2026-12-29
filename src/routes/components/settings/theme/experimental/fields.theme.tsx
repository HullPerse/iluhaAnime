import Combobox from "@/components/ui/combobox.component";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";
import { EffectsCheckbox } from "@/routes/components/settings/theme/effects.theme";
import type { SearchType } from "@/types/search/search";

function ExperimentalFields({
  t,
  searchType,
  playerType,
  readerSettingsStyle,
  animeDetailWidth,
}: {
  t: ReturnType<typeof useI18n>["t"];
  searchType: SearchType;
  playerType: "default" | "modern";
  readerSettingsStyle: "modern" | "standard";
  animeDetailWidth: "default" | "wide";
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
        <span className="windows95-text text-text text-xs font-bold">
          {t("settings.theme.search")}
        </span>
        <div className="group flex min-w-0 items-center gap-1">
          <Combobox
            value={searchType}
            onChange={(value) => patchSettings({ searchType: value })}
            options={[
              { value: "default", label: t("settings.theme.search.default") },
              { value: "modern", label: t("settings.theme.search.modern") },
            ]}
            className="max-w-xs"
          />
        </div>
      </div>
      <EffectsCheckbox
        label={t("settings.theme.experimental.mascot")}
        field="searchMascotEnabled"
      />
      <EffectsCheckbox
        label={t("settings.theme.experimental.statusbar")}
        field="statusBarEnabled"
      />
      <EffectsCheckbox
        label={t("settings.theme.experimental.titlebar")}
        field="customTitleBarEnabled"
      />

      <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
        <span className="windows95-text text-text text-xs font-bold">
          {t("settings.theme.player")}
        </span>
        <div className="group flex min-w-0 items-center gap-1">
          <Combobox
            value={playerType}
            onChange={(value) => patchSettings({ playerType: value })}
            options={[
              { value: "default", label: t("settings.theme.player.default") },
              { value: "modern", label: t("settings.theme.player.modern") },
            ]}
            className="max-w-xs"
          />
        </div>
      </div>
      {playerType !== "modern" && (
        <EffectsCheckbox label={t("settings.theme.player.menu")} field="playerContextMenu" />
      )}
      <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
        <span className="windows95-text text-text text-xs font-bold">
          {t("settings.theme.experimental.readerSettings")}
        </span>
        <Combobox
          label={t("settings.theme.experimental.readerSettings")}
          value={readerSettingsStyle}
          onChange={(value) => patchSettings({ readerSettingsStyle: value })}
          options={[
            {
              value: "standard",
              label: t("settings.theme.experimental.readerSettings.standard"),
            },
            { value: "modern", label: t("settings.theme.experimental.readerSettings.modern") },
          ]}
          className="max-w-xs"
        />
      </div>
      <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
        <span className="windows95-text text-text text-xs font-bold">
          {t("settings.theme.detail.width")}
        </span>
        <div className="group flex min-w-0 items-center gap-1">
          <Combobox
            value={animeDetailWidth}
            onChange={(value) => patchSettings({ animeDetailWidth: value })}
            options={[
              { value: "default", label: t("settings.theme.detail.width.default") },
              { value: "wide", label: t("settings.theme.detail.width.wide") },
            ]}
            className="max-w-xs"
          />
        </div>
      </div>
    </>
  );
}

export default ExperimentalFields;
