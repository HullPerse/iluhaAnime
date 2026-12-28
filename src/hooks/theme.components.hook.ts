import { THEMES } from "@/config/graphics/themes.config";
import { useCell } from "@hullperse/hp_utils/react";
import { resolveTheme } from "@/lib/graphics/theme.resolve.utils";
import { themeAtoms } from "@/store/theme.store";
import type { ThemeDefinition } from "@/types/graphics/theme";
import type { ResolvedThemeComps } from "@/types/graphics/theme.components";

function resolveThemeComps(theme: ThemeDefinition | undefined): ResolvedThemeComps {
  return {
    titlebarArt: theme?.components?.titlebarArt === true,
    cardMeta: theme?.components?.cardMeta ?? "full",
  };
}

export function useThemeComponents(): ResolvedThemeComps {
  const current = useCell(themeAtoms.currentTheme);
  const custom = useCell(themeAtoms.customThemes);
  const patches = useCell(themeAtoms.themePatches);
  const theme = resolveTheme({
    builtins: THEMES,
    customThemes: custom,
    name: current,
    patch: patches[current],
  });

  return resolveThemeComps(theme);
}
