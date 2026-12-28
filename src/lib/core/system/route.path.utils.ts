import { isString } from "@hullperse/hp_utils/is";

export function readRoutePath(): string {
  if (typeof window !== "undefined" && isString(window.location?.pathname)) {
    return window.location.pathname;
  }

  return "/";
}
