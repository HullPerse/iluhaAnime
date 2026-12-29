import { useThemeSettings } from "@/hooks/settings/theme/settings.hook";
import ThemeEditor from "@/routes/components/settings/theme/editor.theme";
import AnimationSection from "@/routes/components/settings/theme/animation.theme";
import ExperimentalSection from "@/routes/components/settings/theme/experimental/section.theme";
import ThemeLibrary from "@/routes/components/settings/theme/library.theme";
import ThemeProgressSection from "@/routes/components/settings/theme/progress.theme";
import ThemeRetroSection from "@/routes/components/settings/theme/retro.theme";
import ThemeScheduleSection from "@/routes/components/settings/theme/schedule.theme";

function SettingsTheme() {
  const {
    t,
    builtins,
    customThemes,
    currentTheme,
    retroStyle,
    cardEffects,
    searchType,
    playerType,
    readerSettingsStyle,
    animeDetailWidth,
    uiDensity,
    windowEffect,
    windowTintOpacity,
    collectGrpHeadStyle,
    progressStyle,
    themeSchedule,
    showEditor,
    showAdvancedAnimation,
    editingTheme,
    editingBase,
    patchMode,
    importError,
    baseCurrent,
    currentPatch,
    currentDef,
    currentIsBuiltin,
    tintValue,
    tintTooThin,
    closeEditor,
    handlePackEditorOpen,
    handleExport,
    handleExportPatch,
    handleImport,
    handleOpenPackEditor,
    handleClick,
    handleClearThemePatch,
    handlePatchSettings,
    handleChange,
    handleInputChange,
    handleComboboxChange,
    handleButtonClick,
  } = useThemeSettings();

  return (
    <div className="flex flex-col gap-3">
      <ThemeLibrary
        t={t}
        builtins={builtins}
        customThemes={customThemes}
        currentTheme={currentTheme}
        openPackEditor={handlePackEditorOpen}
        handleOpenPackEditor={handleOpenPackEditor}
        handleImport={handleImport}
        currentDef={currentDef}
        handleExport={handleExport}
        currentPatch={currentPatch}
        handleExportPatch={handleExportPatch}
        currentIsBuiltin={currentIsBuiltin}
        baseCurrent={baseCurrent}
        handleClick={handleClick}
        handleClearThemePatch={handleClearThemePatch}
      />

      <ThemeScheduleSection
        t={t}
        builtins={builtins}
        customThemes={customThemes}
        themeSchedule={themeSchedule}
        handlePatchSettings={handlePatchSettings}
        handleChange={handleChange}
        handleInputChange={handleInputChange}
        handleComboboxChange={handleComboboxChange}
      />

      <ThemeRetroSection
        t={t}
        retroStyle={retroStyle}
        uiDensity={uiDensity}
        collectGrpHeadStyle={collectGrpHeadStyle}
      />

      <ThemeProgressSection
        t={t}
        progressStyle={progressStyle}
        cardEffects={cardEffects}
        importError={importError}
      />

      <AnimationSection
        t={t}
        showAdvancedAnimation={showAdvancedAnimation}
        handleButtonClick={handleButtonClick}
      />

      <ExperimentalSection
        t={t}
        searchType={searchType}
        playerType={playerType}
        readerSettingsStyle={readerSettingsStyle}
        animeDetailWidth={animeDetailWidth}
        windowEffect={windowEffect}
        tintValue={tintValue}
        windowTintOpacity={windowTintOpacity}
        tintTooThin={tintTooThin}
        currentTheme={currentTheme}
      />

      {showEditor && (
        <ThemeEditor
          theme={editingTheme}
          baseTheme={editingBase}
          patchMode={patchMode}
          onClose={closeEditor}
        />
      )}
    </div>
  );
}

export default SettingsTheme;
