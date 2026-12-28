import type { ReactNode } from "react";
import { isString } from "@hullperse/hp_utils/is";

export function suffixText(suffix: ReactNode): string {
  return isString(suffix) ? suffix : "";
}
