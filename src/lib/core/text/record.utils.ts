import { isArray, isObject } from "@hullperse/hp_utils/is";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return isObject(value) && !isArray(value);
}
