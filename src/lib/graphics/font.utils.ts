import { attemptSync } from "@hullperse/hp_utils/attempt";
import { isString } from "@hullperse/hp_utils/is";
import { isRecord } from "@/lib/core/text/record.utils";

export const DEFAULT_FONT_FAMILY = '"MS Sans Serif", "Microsoft Sans Serif", "Segoe UI", system-ui';

function quoteFont(name: string): string {
  const escaped = name.replace(/"/g, '\\"');

  return `"${escaped}"`;
}

export function toCssFontFamily(font: string | null): string {
  if (!font) return DEFAULT_FONT_FAMILY;

  return `${quoteFont(font)}, ${DEFAULT_FONT_FAMILY}`;
}

export function resolveFontFamily(): string {
  if (typeof window === "undefined" || !document.documentElement) return DEFAULT_FONT_FAMILY;
  const css = getComputedStyle(document.documentElement).getPropertyValue("--font-family").trim();

  return css.length > 0 ? css : DEFAULT_FONT_FAMILY;
}

export function applyFontFamily(font: string | null): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  const css = toCssFontFamily(font);
  document.documentElement.style.setProperty("--font-family", css, "important");
  attemptSync(() => {
    if (font) localStorage.setItem("appFont", font);
    else localStorage.removeItem("appFont");
  });
}

export function getStoredAppFont(): string | null {
  const [font, error] = attemptSync((): string | null => {
    const direct = localStorage.getItem("appFont");

    if (direct && direct.trim().length > 0) return direct;
    const raw = localStorage.getItem("settings");

    if (raw) {
      const parsed: unknown = JSON.parse(raw);

      if (isRecord(parsed)) {
        const state = isRecord(parsed.state) ? parsed.state : parsed;
        const stored = state.appFont;

        if (isString(stored) && stored.trim().length > 0) return stored;
      }
    }

    return null;
  });

  if (error) return null;

  return font;
}
