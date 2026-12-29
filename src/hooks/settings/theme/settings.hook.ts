import { useCallback, useState } from "react";

import { useCell } from "@hullperse/hp_utils/react";
import { THEMES } from "@/config/graphics/themes.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useThemeSchedule } from "@/hooks/settings/theme/schedule.hook";
import { windowTintAlpha } from "@/lib/graphics/palette.utils";
import { downloadJson, importThemeFile } from "@/lib/graphics/theme/io.utils";
import { resolveTheme } from "@/lib/graphics/theme.resolve.utils";
import { settingsAtoms } from "@/store/settings.store";
import {
  clearThemePatch,
  setTheme,
  themeAtoms,
  themePatchToJson,
  themeToJson,
} from "@/store/theme.store";
import type { ThemeDefinition } from "@/types/graphics/theme";

const TINT_SLIDER_MIN = 0.5;

export function useThemeSettings() {
  const { t } = useI18n();
  const currentTheme = useCell(themeAtoms.currentTheme);
  const retroStyle = useCell(settingsAtoms.retroStyle);
  const cardEffects = useCell(settingsAtoms.cardEffects);
  const searchType = useCell(settingsAtoms.searchType);
  const playerType = useCell(settingsAtoms.playerType);
  const readerSettingsStyle = useCell(settingsAtoms.readerSettingsStyle);
  const animeDetailWidth = useCell(settingsAtoms.animeDetailWidth);
  const uiDensity = useCell(settingsAtoms.uiDensity);
  const windowEffect = useCell(settingsAtoms.windowEffect);
  const windowTintOpacity = useCell(settingsAtoms.windowTintOpacity);
  const collectGrpHeadStyle = useCell(settingsAtoms.collectionGroupHeaderStyle);
  const progressStyle = useCell(settingsAtoms.progressStyle);
  const themeSchedule = useCell(settingsAtoms.themeSchedule);
  const customThemes = useCell(themeAtoms.customThemes);
  const themePatches = useCell(themeAtoms.themePatches);
  const [showEditor, setShowEditor] = useState<boolean>(false);
  const [showAdvancedAnimation, setAdvancedAnimation] = useState<boolean>(false);
  const [editingTheme, setEditingTheme] = useState<ThemeDefinition | undefined>();
  const [editingBase, setEditingBase] = useState<ThemeDefinition | undefined>();
  const [patchMode, setPatchMode] = useState<boolean>(false);
  const [importError, setImportError] = useState<string>("");

  const builtins = THEMES;
  const baseCurrent = [...builtins, ...customThemes].find((t) => t.name === currentTheme);
  const currentPatch = themePatches[currentTheme];
  const currentDef =
    baseCurrent === undefined
      ? undefined
      : resolveTheme({
          builtins,
          customThemes,
          name: currentTheme,
          patch: currentPatch,
        });
  const currentIsBuiltin = builtins.some((t) => t.name === currentTheme);

  const closeEditor = () => {
    setTheme(currentTheme);
    setShowEditor(false);
    setEditingTheme(undefined);
    setEditingBase(undefined);
    setPatchMode(false);
  };

  const handlePackEditorOpen = useCallback<(theme?: ThemeDefinition) => void>(
    (theme?: ThemeDefinition) => {
      setEditingTheme(theme);
      setEditingBase(undefined);
      setPatchMode(false);
      setShowEditor(true);
    },
    [setEditingTheme, setEditingBase, setPatchMode, setShowEditor],
  );

  const tintFloor = currentDef
    ? windowTintAlpha(currentDef.colors.primary, currentDef.colors.text)
    : TINT_SLIDER_MIN;
  const tintValue = windowTintOpacity ?? tintFloor;
  const tintTooThin = tintValue < tintFloor;

  const handleExport = () => {
    if (currentDef) downloadJson(themeToJson(currentDef), `${currentDef.name}.json`);
  };

  const handleExportPatch = () => {
    if (currentPatch) {
      downloadJson(themePatchToJson(currentTheme, currentPatch), `${currentTheme}.patch.json`);
    }
  };

  const handleImport = () => importThemeFile(t, builtins, setImportError);

  const handleOpenPackEditor = useCallback<() => void>(
    () => handlePackEditorOpen(),
    [handlePackEditorOpen],
  );
  const handleClick = useCallback<() => void>(() => {
    setEditingTheme(currentDef);
    setEditingBase(baseCurrent);
    setPatchMode(true);
    setShowEditor(true);
  }, [setEditingTheme, currentDef, setEditingBase, baseCurrent, setPatchMode, setShowEditor]);
  const handleClearThemePatch = useCallback<() => void>(
    () => clearThemePatch(currentTheme),
    [currentTheme],
  );
  const { handlePatchSettings, handleChange, handleInputChange, handleComboboxChange } =
    useThemeSchedule(themeSchedule);
  const handleButtonClick = useCallback<() => void>(
    () => setAdvancedAnimation((value) => !value),
    [setAdvancedAnimation],
  );

  return {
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
    tintFloor,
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
  };
}
