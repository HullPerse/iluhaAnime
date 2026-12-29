import { Button } from "@/components/ui/button.component";
import Slider from "@/components/ui/range.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { ThemeDefinition } from "@/types/graphics/theme";

import { ThemePreview } from "@/routes/components/settings/theme/editor/theme.preview.editor";

export function ThemeEditorFooter({
  colors,
  name,
  radius,
  theme,
  onOpacityChange,
  onResetAutocomplete,
  onCancel,
  onSave,
}: {
  colors: ThemeDefinition["colors"];
  name: string;
  radius: NonNullable<ThemeDefinition["radius"]>;
  theme: ThemeDefinition | undefined;
  onOpacityChange: (value: number) => void;
  onResetAutocomplete: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useI18n();

  return (
    <>
      <Slider
        label={t("settings.theme.autocomplete.opacity")}
        min={0}
        max={1}
        step={0.05}
        value={colors.autocompleteOpacity ?? 0.6}
        onChange={onOpacityChange}
        suffix="%"
      />

      <ThemePreview
        name={name}
        radius={radius}
        colors={colors}
        gradient={theme?.titlebarGradient}
      />

      <div className="mt-1 flex justify-end gap-1">
        <Button onClick={onResetAutocomplete}>{t("settings.theme.autocomplete.reset")}</Button>
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
        <Button onClick={onSave} disabled={!name.trim()}>
          {t("settings.theme.save")}
        </Button>
      </div>
    </>
  );
}
