import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { removeCustomTheme, setTheme } from "@/store/theme.store";
import { ThemePicker } from "@/routes/components/settings/theme/picker.theme";
import type { ThemeDefinition, ThemePatch } from "@/types/graphics/theme";

function ThemeLibrary({
  t,
  builtins,
  customThemes,
  currentTheme,
  openPackEditor,
  handleOpenPackEditor,
  handleImport,
  currentDef,
  handleExport,
  currentPatch,
  handleExportPatch,
  currentIsBuiltin,
  baseCurrent,
  handleClick,
  handleClearThemePatch,
}: {
  t: ReturnType<typeof useI18n>["t"];
  builtins: ThemeDefinition[];
  customThemes: ThemeDefinition[];
  currentTheme: string;
  openPackEditor: (theme?: ThemeDefinition) => void;
  handleOpenPackEditor: () => void;
  handleImport: () => void;
  currentDef: ThemeDefinition | undefined;
  handleExport: () => void;
  currentPatch: ThemePatch | undefined;
  handleExportPatch: () => void;
  currentIsBuiltin: boolean;
  baseCurrent: ThemeDefinition | undefined;
  handleClick: () => void;
  handleClearThemePatch: () => void;
}) {
  return (
    <section className="ui-panel" data-find-section="theme.themes">
      <div className="ui-titlebar">
        <span className="text-title-text font-bold">{t("settings.theme")}</span>
      </div>
      <div className="flex flex-col gap-1 p-2">
        <ThemePicker
          builtins={builtins}
          customThemes={customThemes}
          currentTheme={currentTheme}
          onSelect={setTheme}
          onEdit={openPackEditor}
          onDelete={removeCustomTheme}
        />

        <div className="mt-1 flex items-center gap-2">
          <Button onClick={handleOpenPackEditor}>{t("settings.theme.create.title")}</Button>
          <Button onClick={handleImport}>{t("settings.theme.import")}</Button>
          <Button rendered={!!currentDef} onClick={handleExport}>
            {t("settings.theme.export")}
          </Button>
          {currentPatch && (
            <Button onClick={handleExportPatch}>{t("settings.theme.patch.export")}</Button>
          )}
          {currentIsBuiltin && currentDef && baseCurrent && (
            <Button onClick={handleClick}>{t("settings.theme.customize")}</Button>
          )}
          {currentPatch && (
            <Button variant="link" onClick={handleClearThemePatch}>
              {t("settings.theme.customize.reset")}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

export default ThemeLibrary;
