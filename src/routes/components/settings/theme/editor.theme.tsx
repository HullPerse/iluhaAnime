import type { ChangeEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import Combobox from "@/components/ui/combobox.component";
import { Input } from "@/components/ui/input.component";
import Slider from "@/components/ui/range.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { previewTheme } from "@/lib/core/ui/appearance.utils";
import { buildThemeColors, readImagePalette } from "@/lib/graphics/palette.utils";
import {
  DEFAULT_COLORS,
  buildComponents,
  buildThemeName,
  editorHeaderKey,
  saveTheme,
} from "@/lib/graphics/theme.editor.utils";
import { themeAtoms } from "@/store/theme.store";
import type {
  ThemeColorKey,
  ThemeComponents,
  ThemeDefinition,
  ThemeOverrideKey,
} from "@/types/graphics/theme";

import { ColorGrid } from "@/routes/components/settings/theme/editor/color.grid.editor";
import { OverridesSection } from "@/routes/components/settings/theme/editor/overrides.section.editor";
import { PaletteSection } from "@/routes/components/settings/theme/editor/palette.section.editor";
import { ThemePreview } from "@/routes/components/settings/theme/editor/theme.preview.editor";

function ThemeEditor({
  theme,
  baseTheme,
  patchMode = false,
  onClose,
}: {
  theme?: ThemeDefinition;
  baseTheme?: ThemeDefinition;
  patchMode?: boolean;
  onClose: () => void;
}) {
  const currentTheme = useCell(themeAtoms.currentTheme);
  const { t } = useI18n();
  const isEdit = !!theme && !patchMode;
  const fileRef = useRef<HTMLInputElement>(null);
  const [paletteFile, setPaletteFile] = useState<File | null>(null);

  const [name, setName] = useState<string>(theme?.label ?? "");
  const [radius, setRadius] = useState<NonNullable<ThemeDefinition["radius"]>>(
    theme?.radius ?? "none",
  );
  const [bevel, setBevel] = useState<NonNullable<ThemeDefinition["bevel"]>>(
    theme?.bevel ?? "raised",
  );
  const [overlay, setOverlay] = useState<NonNullable<ThemeDefinition["overlay"]>>(
    theme?.overlay ?? "none",
  );
  const [selected, setSelected] = useState<ThemeColorKey>("primary");
  const [palette, setPalette] = useState<string[]>([]);
  const [paletteFailed, setPaletteFailed] = useState<boolean>(false);
  const [colors, setColors] = useState<ThemeDefinition["colors"]>(() => ({
    ...DEFAULT_COLORS,
    ...theme?.colors,
    autocomplete: theme?.colors.autocomplete ?? theme?.colors.muted ?? DEFAULT_COLORS.autocomplete,
    autocompleteOpacity: theme?.colors.autocompleteOpacity ?? DEFAULT_COLORS.autocompleteOpacity,
  }));
  const [overrides, setOverrides] = useState<ThemeDefinition["overrides"]>(() => ({
    ...theme?.overrides,
  }));
  const [titlebarArt, setTitlebarArt] = useState<boolean>(theme?.components?.titlebarArt === true);
  const [cardMeta, setCardMeta] = useState<NonNullable<ThemeComponents["cardMeta"]>>(
    theme?.components?.cardMeta ?? "full",
  );

  useEffect(() => {
    if (paletteFile === null) return;
    const url = URL.createObjectURL(paletteFile);
    const image = new window.Image();
    image.onload = () => {
      const found = readImagePalette(image);
      setPalette(found);
      setPaletteFailed(found.length === 0);
    };

    image.onerror = () => {
      setPalette([]);
      setPaletteFailed(true);
    };

    image.src = url;

    return () => {
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [paletteFile]);

  useEffect(() => {
    if (!theme || currentTheme !== theme.name) return;
    previewTheme({
      ...theme,
      bevel,
      colors,
      components: buildComponents(titlebarArt, cardMeta),
      overlay,
      overrides,
      radius,
    });
  }, [bevel, cardMeta, colors, currentTheme, overlay, overrides, radius, theme, titlebarArt]);

  const handleColorPatch = useCallback<(key: ThemeColorKey, value: string) => void>(
    (key: ThemeColorKey, value: string) => setColors((prev) => ({ ...prev, [key]: value })),
    [setColors],
  );

  const patchOverride = (key: ThemeOverrideKey, value: string) =>
    setOverrides((prev) => ({ ...prev, [key]: value }));

  const resetOverride = (key: ThemeOverrideKey) =>
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[key];

      return next;
    });

  const handleFile = (file: File) => {
    setPaletteFile(file);
  };

  const handleSave = () => {
    if (!name.trim()) return;
    const safeName = buildThemeName(name, theme, patchMode, baseTheme);
    const savedOverrides =
      overrides && Object.keys(overrides).length > 0 ? { ...overrides } : undefined;
    const savedComponents = buildComponents(titlebarArt, cardMeta);
    const draft: ThemeDefinition = {
      ...theme,
      bevel,
      colors: { ...colors },
      components: savedComponents,
      label: name.trim(),
      name: safeName,
      overlay,
      overrides: savedOverrides,
      radius,
    };
    saveTheme(draft, currentTheme, patchMode, baseTheme);
    onClose();
  };

  const header = t(editorHeaderKey({ patchMode, isEdit }));

  const handleSetName = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => setName(e.target.value),
    [setName],
  );
  const handleClick = useCallback<() => void | undefined>(
    () => fileRef.current?.click(),
    [fileRef],
  );
  const handleSetColors = useCallback<() => void>(
    () => setColors((prev) => ({ ...prev, ...buildThemeColors(palette) })),
    [setColors, palette],
  );
  const handlePatchColor = useCallback<(color: string) => void>(
    (color) => handleColorPatch(selected, color),
    [handleColorPatch, selected],
  );
  const handleChange = useCallback<(value: number) => void>(
    (value) => setColors((prev) => ({ ...prev, autocompleteOpacity: value })),
    [setColors],
  );
  const handleButtonClick = useCallback<() => void>(
    () =>
      setColors((prev) => ({
        ...prev,
        autocomplete: prev.muted,
        autocompleteOpacity: 0.6,
      })),
    [setColors],
  );

  return (
    <Modal header={header} onClose={onClose}>
      <div className="flex flex-col gap-3 p-2">
        <renderParts.part1
          t={t}
          name={name}
          patchMode={patchMode}
          handleSetName={handleSetName}
          fileRef={fileRef}
          palette={palette}
          paletteFailed={paletteFailed}
          handleClick={handleClick}
          handleSetColors={handleSetColors}
          handleFile={handleFile}
          handlePatchColor={handlePatchColor}
          colors={colors}
          selected={selected}
          setSelected={setSelected}
          patchColor={handleColorPatch}
          overrides={overrides}
          patchOverride={patchOverride}
          resetOverride={resetOverride}
          radius={radius}
          setRadius={setRadius}
          bevel={bevel}
          setBevel={setBevel}
          overlay={overlay}
          setOverlay={setOverlay}
          cardMeta={cardMeta}
          setCardMeta={setCardMeta}
          titlebarArt={titlebarArt}
          setTitlebarArt={setTitlebarArt}
        />

        <renderParts.part2
          t={t}
          colors={colors}
          handleChange={handleChange}
          name={name}
          radius={radius}
          theme={theme}
          handleButtonClick={handleButtonClick}
          onClose={onClose}
          handleSave={handleSave}
        />
      </div>
    </Modal>
  );
}

export default ThemeEditor;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  name,
  patchMode,
  handleSetName,
  fileRef,
  palette,
  paletteFailed,
  handleClick,
  handleSetColors,
  handleFile,
  handlePatchColor,
  colors,
  selected,
  setSelected,
  patchColor,
  overrides,
  patchOverride,
  resetOverride,
  radius,
  setRadius,
  bevel,
  setBevel,
  overlay,
  setOverlay,
  cardMeta,
  setCardMeta,
  titlebarArt,
  setTitlebarArt,
}: {
  t: ReturnType<typeof useI18n>["t"];
  name: string;
  patchMode: boolean;
  handleSetName: (e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  fileRef: React.RefObject<HTMLInputElement | null>;
  palette: string[];
  paletteFailed: boolean;
  handleClick: () => void | undefined;
  handleSetColors: () => void;
  handleFile: (file: File) => void;
  handlePatchColor: (color: string) => void;
  colors: {
    background: string;
    primary: string;
    secondary: string;
    text: string;
    muted: string;
    autocomplete?: string | undefined;
    autocompleteOpacity?: number | undefined;
    highlight: string;
    destructive: string;
    success: string;
    linkHover: string;
    surface: string;
    field: string;
    winHighlight: string;
    winShadow: string;
  };
  selected: import("@/types/graphics/theme").ThemeColorKey;
  setSelected: React.Dispatch<React.SetStateAction<import("@/types/graphics/theme").ThemeColorKey>>;
  patchColor: (key: import("@/types/graphics/theme").ThemeColorKey, value: string) => void;
  overrides: Partial<Record<import("@/types/graphics/theme").ThemeOverrideKey, string>> | undefined;
  patchOverride: (key: import("@/types/graphics/theme").ThemeOverrideKey, value: string) => void;
  resetOverride: (key: import("@/types/graphics/theme").ThemeOverrideKey) => void;
  radius: NonNullable<"all" | "frame" | "none" | undefined>;
  setRadius: React.Dispatch<
    React.SetStateAction<NonNullable<"all" | "frame" | "none" | undefined>>
  >;
  bevel: NonNullable<"flat" | "raised" | undefined>;
  setBevel: React.Dispatch<React.SetStateAction<NonNullable<"flat" | "raised" | undefined>>>;
  overlay: NonNullable<"grid" | "none" | "scanlines" | undefined>;
  setOverlay: React.Dispatch<
    React.SetStateAction<NonNullable<"grid" | "none" | "scanlines" | undefined>>
  >;
  cardMeta: NonNullable<"full" | "short" | undefined>;
  setCardMeta: React.Dispatch<React.SetStateAction<NonNullable<"full" | "short" | undefined>>>;
  titlebarArt: boolean;
  setTitlebarArt: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <>
      <label className="windows95-text text-text flex items-center gap-2">
        <span className="w-24 shrink-0">{t("settings.theme.name")}</span>
        <Input
          value={name}
          disabled={patchMode}
          onChange={handleSetName}
          placeholder={t("settings.theme.name.placeholder")}
        />
      </label>
      {patchMode && <span className="text-hint text-xs">{t("settings.theme.patch.hint")}</span>}

      <PaletteSection
        fileRef={fileRef}
        palette={palette}
        paletteFailed={paletteFailed}
        onLoad={handleClick}
        onApply={handleSetColors}
        onFile={handleFile}
        onPick={handlePatchColor}
      />

      <ColorGrid colors={colors} selected={selected} onSelect={setSelected} onPick={patchColor} />

      <OverridesSection
        colors={colors}
        overrides={overrides}
        onPick={patchOverride}
        onReset={resetOverride}
      />

      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
        <div className="flex items-center gap-2 px-1">
          <span className="windows95-text text-text w-24 shrink-0 truncate">
            {t("settings.theme.shape.radius")}
          </span>
          <Combobox<typeof radius>
            value={radius}
            onChange={setRadius}
            options={[
              { value: "none", label: t("settings.theme.shape.radius.none") },
              { value: "frame", label: t("settings.theme.shape.radius.frame") },
              { value: "all", label: t("settings.theme.shape.radius.all") },
            ]}
            className="max-w-xs"
          />
        </div>
        <div className="flex items-center gap-2 px-1">
          <span className="windows95-text text-text w-24 shrink-0 truncate">
            {t("settings.theme.shape.bevel")}
          </span>
          <Combobox<typeof bevel>
            value={bevel}
            onChange={setBevel}
            options={[
              { value: "raised", label: t("settings.theme.shape.bevel.raised") },
              { value: "flat", label: t("settings.theme.shape.bevel.flat") },
            ]}
            className="max-w-xs"
          />
        </div>
        <div className="flex items-center gap-2 px-1">
          <span className="windows95-text text-text w-24 shrink-0 truncate">
            {t("settings.theme.shape.overlay")}
          </span>
          <Combobox<typeof overlay>
            value={overlay}
            onChange={setOverlay}
            options={[
              { value: "none", label: t("settings.theme.shape.overlay.none") },
              { value: "scanlines", label: t("settings.theme.shape.overlay.scanlines") },
              { value: "grid", label: t("settings.theme.shape.overlay.grid") },
            ]}
            className="max-w-xs"
          />
        </div>
        <div className="flex items-center gap-2 px-1">
          <span className="windows95-text text-text w-24 shrink-0 truncate">
            {t("settings.theme.components.cardMeta")}
          </span>
          <Combobox<typeof cardMeta>
            value={cardMeta}
            onChange={setCardMeta}
            options={[
              { value: "full", label: t("settings.theme.components.cardMeta.full") },
              { value: "short", label: t("settings.theme.components.cardMeta.short") },
            ]}
            className="max-w-xs"
          />
        </div>
        <label className="windows95-text text-text flex cursor-pointer items-center gap-2 px-1 select-none">
          <Checkbox checked={titlebarArt} onChange={setTitlebarArt} />
          {t("settings.theme.components.titlebarArt")}
        </label>
      </div>
    </>
  );
}

function renderPart2({
  t,
  colors,
  handleChange,
  name,
  radius,
  theme,
  handleButtonClick,
  onClose,
  handleSave,
}: {
  t: ReturnType<typeof useI18n>["t"];
  colors: {
    background: string;
    primary: string;
    secondary: string;
    text: string;
    muted: string;
    autocomplete?: string | undefined;
    autocompleteOpacity?: number | undefined;
    highlight: string;
    destructive: string;
    success: string;
    linkHover: string;
    surface: string;
    field: string;
    winHighlight: string;
    winShadow: string;
  };
  handleChange: (value: number) => void;
  name: string;
  radius: NonNullable<"all" | "frame" | "none" | undefined>;
  theme: import("@/types/graphics/theme").ThemeDefinition | undefined;
  handleButtonClick: () => void;
  onClose: () => void;
  handleSave: () => void;
}) {
  return (
    <>
      <Slider
        label={t("settings.theme.autocomplete.opacity")}
        min={0}
        max={1}
        step={0.05}
        value={colors.autocompleteOpacity ?? 0.6}
        onChange={handleChange}
        suffix="%"
      />

      <ThemePreview
        name={name}
        radius={radius}
        colors={colors}
        gradient={theme?.titlebarGradient}
      />

      <div className="mt-1 flex justify-end gap-1">
        <Button onClick={handleButtonClick}>{t("settings.theme.autocomplete.reset")}</Button>
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button onClick={handleSave} disabled={!name.trim()}>
          {t("settings.theme.save")}
        </Button>
      </div>
    </>
  );
}
