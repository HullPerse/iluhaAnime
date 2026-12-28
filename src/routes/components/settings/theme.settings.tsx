import type { ChangeEvent } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useCallback, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import Combobox from "@/components/ui/combobox.component";
import { Input } from "@/components/ui/input.component";
import Slider from "@/components/ui/range.component";
import { THEMES } from "@/config/graphics/themes.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { windowTintAlpha } from "@/lib/graphics/palette.utils";
import { findTheme, resolveTheme } from "@/lib/graphics/theme.resolve.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import {
  addCustomTheme,
  clearThemePatch,
  parseThemeFile,
  removeCustomTheme,
  setTheme,
  setThemePatch,
  themeAtoms,
  themePatchToJson,
  themeToJson,
} from "@/store/theme.store";
import type { ThemeDefinition } from "@/types/graphics/theme";

import { SectionResetButton } from "@/routes/components/settings/reset.settings";
import { BackdropSlider } from "@/routes/components/settings/theme/backdrop.theme";
import ThemeEditor from "@/routes/components/settings/theme/editor.theme";
import { EffectsCheckbox } from "@/routes/components/settings/theme/effects.theme";
import { FontSelector } from "@/routes/components/settings/theme/font.theme";
import { ThemePicker } from "@/routes/components/settings/theme/picker.theme";

const TINT_SLIDER_MIN = 0.5;

const handleSliderChange: (value: number) => void = (value) =>
  patchSettings({ windowTintOpacity: value });

function SettingsTheme() {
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

  const downloadJson = (json: string, filename: string) => {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    if (currentDef) downloadJson(themeToJson(currentDef), `${currentDef.name}.json`);
  };

  const handleExportPatch = () => {
    if (currentPatch) {
      downloadJson(themePatchToJson(currentTheme, currentPatch), `${currentTheme}.patch.json`);
    }
  };

  const handleImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async () => {
      const file = input.files?.[0];

      if (!file) return;
      const [text, textError] = await attempt(file.text());

      if (textError) {
        setImportError(t("settings.theme.read.error"));

        return;
      }

      const parsed = parseThemeFile(text, (name) =>
        findTheme(name, builtins, themeAtoms.customThemes.get()),
      );

      if (!parsed) {
        setImportError(t("settings.theme.import.error"));

        return;
      }

      if (parsed.kind === "theme") {
        addCustomTheme(parsed.theme);
        setImportError("");

        return;
      }

      if (!findTheme(parsed.base, builtins, themeAtoms.customThemes.get())) {
        setImportError(t("settings.theme.patch.base.error"));

        return;
      }

      setThemePatch(parsed.base, parsed.patch);
      setTheme(parsed.base);
      setImportError("");
    };

    input.click();
  };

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
  const handlePatchSettings = useCallback<(v: boolean) => void>(
    (v) => patchSettings({ themeSchedule: { ...themeSchedule, enabled: v } }),
    [themeSchedule],
  );
  const handleChange = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => patchSettings({ themeSchedule: { ...themeSchedule, dayStart: e.target.value } }),
    [themeSchedule],
  );
  const handleInputChange = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (e) => patchSettings({ themeSchedule: { ...themeSchedule, nightStart: e.target.value } }),
    [themeSchedule],
  );
  const handleComboboxChange = useCallback<(value: string) => void>(
    (value) => patchSettings({ themeSchedule: { ...themeSchedule, dayTheme: value } }),
    [themeSchedule],
  );
  const handleButtonClick = useCallback<() => void>(
    () => setAdvancedAnimation((value) => !value),
    [setAdvancedAnimation],
  );

  return (
    <div className="flex flex-col gap-3">
      <renderParts.part5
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
        themeSchedule={themeSchedule}
        handlePatchSettings={handlePatchSettings}
        handleChange={handleChange}
        handleInputChange={handleInputChange}
        handleComboboxChange={handleComboboxChange}
      />

      <renderParts.part6
        t={t}
        retroStyle={retroStyle}
        uiDensity={uiDensity}
        collectGrpHeadStyle={collectGrpHeadStyle}
      />

      <renderParts.part7
        t={t}
        progressStyle={progressStyle}
        cardEffects={cardEffects}
        importError={importError}
      />

      <renderParts.part8
        t={t}
        showAdvancedAnimation={showAdvancedAnimation}
        handleButtonClick={handleButtonClick}
        searchType={searchType}
        playerType={playerType}
        readerSettingsStyle={readerSettingsStyle}
        animeDetailWidth={animeDetailWidth}
        windowEffect={windowEffect}
        tintValue={tintValue}
        windowTintOpacity={windowTintOpacity}
        tintTooThin={tintTooThin}
        currentTheme={currentTheme}
        showEditor={showEditor}
        editingTheme={editingTheme}
        editingBase={editingBase}
        patchMode={patchMode}
        closeEditor={closeEditor}
      />
    </div>
  );
}

export default SettingsTheme;

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
  part5: renderPart5,
  part6: renderPart6,
  part7: renderPart7,
  part8: renderPart8,
};

function renderPart1({
  t,
  searchType,
  playerType,
  readerSettingsStyle,
  animeDetailWidth,
}: {
  t: ReturnType<typeof useI18n>["t"];
  searchType: import("@/types/search/search").SearchType;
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

function renderPart2({
  t,
  windowEffect,
  tintValue,
  windowTintOpacity,
  tintTooThin,
  currentTheme,
}: {
  t: ReturnType<typeof useI18n>["t"];
  windowEffect: import("@/types/ui/settings").WindowEffect;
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

function renderPart3({ t }: { t: ReturnType<typeof useI18n>["t"] }) {
  return (
    <div className="ui-titlebar group flex items-center justify-between gap-1">
      <span className="text-title-text font-bold">{t("settings.theme.experimental")}</span>
      <SectionResetButton sectionId="theme.experimental" />
    </div>
  );
}

function renderPart4({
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
  searchType: import("@/types/search/search").SearchType;
  playerType: "default" | "modern";
  readerSettingsStyle: "modern" | "standard";
  animeDetailWidth: "default" | "wide";
  windowEffect: import("@/types/ui/settings").WindowEffect;
  tintValue: number;
  windowTintOpacity: number | null;
  tintTooThin: boolean;
  currentTheme: string;
}) {
  return (
    <div className="flex flex-col gap-1 p-2">
      <renderParts.part1
        t={t}
        searchType={searchType}
        playerType={playerType}
        readerSettingsStyle={readerSettingsStyle}
        animeDetailWidth={animeDetailWidth}
      />
      <renderParts.part2
        t={t}
        windowEffect={windowEffect}
        tintValue={tintValue}
        windowTintOpacity={windowTintOpacity}
        tintTooThin={tintTooThin}
        currentTheme={currentTheme}
      />
    </div>
  );
}

function renderPart5({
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
  themeSchedule,
  handlePatchSettings,
  handleChange,
  handleInputChange,
  handleComboboxChange,
}: {
  t: ReturnType<typeof useI18n>["t"];
  builtins: import("@/types/graphics/theme").ThemeDefinition[];
  customThemes: import("@/types/graphics/theme").ThemeDefinition[];
  currentTheme: string;
  openPackEditor: (theme?: import("@/types/graphics/theme").ThemeDefinition) => void;
  handleOpenPackEditor: () => void;
  handleImport: () => void;
  currentDef: import("@/types/graphics/theme").ThemeDefinition | undefined;
  handleExport: () => void;
  currentPatch: import("@/types/graphics/theme").ThemePatch;
  handleExportPatch: () => void;
  currentIsBuiltin: boolean;
  baseCurrent: import("@/types/graphics/theme").ThemeDefinition | undefined;
  handleClick: () => void;
  handleClearThemePatch: () => void;
  themeSchedule: import("@/types/ui/settings").ThemeSchedule;
  handlePatchSettings: (v: boolean) => void;
  handleChange: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  handleInputChange: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  handleComboboxChange: (value: string) => void;
}) {
  return (
    <>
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

      <section className="ui-panel" data-find-section="theme.schedule">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.theme.schedule")}</span>
          <SectionResetButton sectionId="theme.schedule" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <label className="windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
            <Checkbox checked={themeSchedule.enabled} onChange={handlePatchSettings} />
            {t("settings.theme.schedule.enable")}
          </label>
          <label className="windows95-text text-text flex items-center gap-2">
            <span className="w-48">{t("settings.theme.schedule.day")}</span>
            <Input
              type="time"
              className="w-28"
              value={themeSchedule.dayStart}
              onChange={handleChange}
            />
            <span className="windows95-text text-text">-</span>
            <Input
              type="time"
              className="w-28"
              value={themeSchedule.nightStart}
              onChange={handleInputChange}
            />
          </label>
          <label className="windows95-text text-text flex items-center gap-2">
            <span className="w-48">{t("settings.theme.schedule.day.theme")}</span>
            <Combobox
              className="max-w-xs"
              value={themeSchedule.dayTheme}
              onChange={handleComboboxChange}
              options={[...builtins, ...customThemes].map((theme) => ({
                value: theme.name,
                label: theme.label,
              }))}
            />
          </label>
          <label className="windows95-text text-text flex items-center gap-2">
            <span className="w-48">{t("settings.theme.schedule.night.theme")}</span>
            <Combobox
              className="max-w-xs"
              value={themeSchedule.nightTheme}
              onChange={(value) =>
                patchSettings({ themeSchedule: { ...themeSchedule, nightTheme: value } })
              }
              options={[...builtins, ...customThemes].map((theme) => ({
                value: theme.name,
                label: theme.label,
              }))}
            />
          </label>
        </div>
      </section>
    </>
  );
}

function renderPart6({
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

function renderPart7({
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

function renderPart8({
  t,
  showAdvancedAnimation,
  handleButtonClick,
  searchType,
  playerType,
  readerSettingsStyle,
  animeDetailWidth,
  windowEffect,
  tintValue,
  windowTintOpacity,
  tintTooThin,
  currentTheme,
  showEditor,
  editingTheme,
  editingBase,
  patchMode,
  closeEditor,
}: {
  t: ReturnType<typeof useI18n>["t"];
  showAdvancedAnimation: boolean;
  handleButtonClick: () => void;
  searchType: import("@/types/search/search").SearchType;
  playerType: "default" | "modern";
  readerSettingsStyle: "modern" | "standard";
  animeDetailWidth: "default" | "wide";
  windowEffect: import("@/types/ui/settings").WindowEffect;
  tintValue: number;
  windowTintOpacity: number | null;
  tintTooThin: boolean;
  currentTheme: string;
  showEditor: boolean;
  editingTheme: import("@/types/graphics/theme").ThemeDefinition | undefined;
  editingBase: import("@/types/graphics/theme").ThemeDefinition | undefined;
  patchMode: boolean;
  closeEditor: () => void;
}) {
  return (
    <>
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
              <EffectsCheckbox
                label={t("settings.theme.animate.sections")}
                field="animateSections"
              />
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

      <section className="ui-panel" data-find-section="theme.experimental">
        <renderParts.part3 t={t} />

        <renderParts.part4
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
      </section>

      {showEditor && (
        <ThemeEditor
          theme={editingTheme}
          baseTheme={editingBase}
          patchMode={patchMode}
          onClose={closeEditor}
        />
      )}
    </>
  );
}
