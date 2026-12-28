import { attemptSync } from "@hullperse/hp_utils/attempt";
import { isObject, isString, readProperty } from "@hullperse/hp_utils/is";

export function readThemeName(): string {
  const dataset = typeof document !== "undefined" ? document.documentElement?.dataset : undefined;

  if (dataset?.theme) return dataset.theme;

  if (typeof localStorage === "undefined") return "win95";
  const [raw, readError] = attemptSync(() => localStorage.getItem("themeVars"));

  if (readError !== null || !raw) return "win95";
  const [parsed, parseError] = attemptSync((): unknown => JSON.parse(raw));

  if (parseError !== null || !isObject(parsed)) return "win95";

  return readProperty(parsed, "themeName", isString) ?? "win95";
}
