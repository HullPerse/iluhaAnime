import { useEffect, useRef, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useThemeEditorActions } from "@/hooks/settings/theme/editor.hook";
import { useThemePalette } from "@/hooks/settings/theme/palette.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { previewTheme } from "@/lib/core/ui/appearance.utils";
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
import { ThemeEditorFooter } from "@/routes/components/settings/theme/editor/footer.editor";
import { ThemeNameField } from "@/routes/components/settings/theme/editor/name/field.editor";
import { OverridesSection } from "@/routes/components/settings/theme/editor/overrides.section.editor";
import { PaletteSection } from "@/routes/components/settings/theme/editor/palette.section.editor";
import { ShapeSection } from "@/routes/components/settings/theme/editor/shape/section.editor";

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
  const { setPaletteFile, palette, paletteFailed } = useThemePalette();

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
  const {
    handleColorPatch,
    handleSetName,
    handleClick,
    handleSetColors,
    handlePatchColor,
    handleChange,
    handleButtonClick,
  } = useThemeEditorActions({ palette, selected, fileRef, setColors, setName });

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

  return (
    <Modal header={header} onClose={onClose}>
      <div className="flex flex-col gap-3 p-2">
        <ThemeNameField name={name} patchMode={patchMode} onNameChange={handleSetName} />
        <PaletteSection
          fileRef={fileRef}
          palette={palette}
          paletteFailed={paletteFailed}
          onLoad={handleClick}
          onApply={handleSetColors}
          onFile={handleFile}
          onPick={handlePatchColor}
        />
        <ColorGrid
          colors={colors}
          selected={selected}
          onSelect={setSelected}
          onPick={handleColorPatch}
        />
        <OverridesSection
          colors={colors}
          overrides={overrides}
          onPick={patchOverride}
          onReset={resetOverride}
        />
        <ShapeSection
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
        <ThemeEditorFooter
          colors={colors}
          name={name}
          radius={radius}
          theme={theme}
          onOpacityChange={handleChange}
          onResetAutocomplete={handleButtonClick}
          onCancel={onClose}
          onSave={handleSave}
        />
      </div>
    </Modal>
  );
}

export default ThemeEditor;
