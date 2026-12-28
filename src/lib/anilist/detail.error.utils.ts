import { toError } from "@hullperse/hp_utils/attempt";

import type { TFunc } from "@/types/core/i18n";

export function detailErrorText(error: unknown, isLoggedIn: boolean, t: TFunc): string {
  const message = error == null ? "" : toError(error).message;

  if (!isLoggedIn && /403/.test(message)) return t("anilist.details.login.required");

  if (/404|Not Found/i.test(message)) return t("anilist.details.unavailable");

  return error == null ? t("anilist.details.load.error") : message;
}
