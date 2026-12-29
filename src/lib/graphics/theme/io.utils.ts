import type { Dispatch, SetStateAction } from "react";

import { attempt } from "@hullperse/hp_utils/attempt";
import type { useI18n } from "@/hooks/i18n.hook";
import { findTheme } from "@/lib/graphics/theme.resolve.utils";
import {
  addCustomTheme,
  parseThemeFile,
  setTheme,
  setThemePatch,
  themeAtoms,
} from "@/store/theme.store";
import type { ThemeDefinition } from "@/types/graphics/theme";

export function downloadJson(json: string, filename: string): void {
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function importThemeFile(
  t: ReturnType<typeof useI18n>["t"],
  builtins: ThemeDefinition[],
  setImportError: Dispatch<SetStateAction<string>>,
): void {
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
}
