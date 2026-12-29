import Combobox from "@/components/ui/combobox.component";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";

function ThemeRetroSection({
  t,
  retroStyle,
  uiDensity,
  collectGrpHeadStyle,
}: {
  t: ReturnType<typeof useI18n>["t"];
  retroStyle: "classic" | "high-contrast" | "soft";
  uiDensity: "comfortable" | "compact";
  collectGrpHeadStyle: "folder" | "torrent";
}) {
  return (
    <>
      <section className="ui-panel" data-find-section="theme.retro">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.theme.retro.style")}</span>
          <SectionResetButton sectionId="theme.retro" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text text-xs font-bold">
              {t("settings.theme.retro.style")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <Combobox
                value={retroStyle}
                onChange={(value) => patchSettings({ retroStyle: value })}
                options={[
                  { value: "classic", label: t("settings.theme.retro.classic") },
                  { value: "soft", label: t("settings.theme.retro.soft") },
                  {
                    value: "high-contrast",
                    label: t("settings.theme.retro.contrast"),
                  },
                ]}
                className="max-w-xs"
              />
            </div>

            <span className="windows95-text text-text text-xs font-bold">
              {t("settings.theme.density")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <Combobox
                value={uiDensity}
                onChange={(value) => patchSettings({ uiDensity: value })}
                options={[
                  {
                    value: "comfortable",
                    label: t("settings.theme.density.comfortable"),
                  },
                  { value: "compact", label: t("settings.theme.density.compact") },
                ]}
                className="max-w-xs"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="ui-panel" data-find-section="theme.collection">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">
            {t("settings.theme.collection.headers")}
          </span>
          <SectionResetButton sectionId="theme.collection" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text text-xs font-bold">
              {t("settings.theme.collection.headers")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <Combobox
                value={collectGrpHeadStyle}
                onChange={(value) =>
                  patchSettings({
                    collectionGroupHeaderStyle: value,
                  })
                }
                options={[
                  {
                    value: "torrent",
                    label: t("settings.theme.collection.headers.torrent"),
                  },
                  {
                    value: "folder",
                    label: t("settings.theme.collection.headers.folder"),
                  },
                ]}
                className="max-w-xs"
              />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default ThemeRetroSection;
