import { toError } from "@hullperse/hp_utils/attempt";
import { isError, isNullish } from "@hullperse/hp_utils/is";

import type { TFunc } from "@/types/core/i18n";

/** Turns the Rust error classes and validation failures into one short message. */
export function newsErrorText(error: unknown, t: TFunc): string {
  if (isNullish(error)) return "";

  if (isError(error) && error.name === "ZodError") return t("news.error.badShape");
  const message = toError(error).message;

  if (message.startsWith("blocked:")) return t("news.error.blocked");

  if (message.startsWith("bad-shape:")) return t("news.error.badShape");

  if (message.startsWith("unreachable:")) return t("news.error.unreachable");

  return message;
}
