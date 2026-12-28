import { isString } from "@hullperse/hp_utils/is";
import { createMatch, DEFAULT } from "@hullperse/hp_utils/match";
import type { TranslationKey } from "@/lib/locale/i18n.utils";
import type { RutrackerErrorCode } from "@/types/search/search";

const getErrorKey = createMatch({
  wrong_credentials: "search.rutracker.err.wrong.credentials",
  blocked: "search.rutracker.err.blocked",
  network: "search.rutracker.err.network",
  login_failed: "search.rutracker.err.login.failed",
  session_failed: "search.rutracker.err.session.failed",
  cookies_invalid: "search.rutracker.err.cookies.invalid",
  cookies_parse: "search.rutracker.err.cookies.parse",
  proxy_invalid: "search.rutracker.err.proxy.invalid",
  proxy_socks5_auth_unsupported: "search.rutracker.err.proxy.socks5.auth",
  webview_open: "search.rutracker.err.webview.open",
  webview_save: "search.rutracker.err.webview.save",
  webview_not_found: "search.rutracker.err.webview.not.found",
  no_cookies: "search.rutracker.err.no.cookies",
  no_session: "search.rutracker.err.no.session",
  [DEFAULT]: "search.rutracker.err.unknown",
} satisfies Record<RutrackerErrorCode, TranslationKey> & { [DEFAULT]?: TranslationKey });

export function mapError(error: string | Error, t: (key: TranslationKey) => string): string {
  const raw = isString(error) ? error : error.message;
  const code = raw.split(":")[0].trim();
  const label = t(getErrorKey(code));

  if (code === "network") {
    const detail = raw.split(":").slice(1).join(":").trim();

    if (detail) return `${label}\n${detail}`;
  }

  return label;
}
