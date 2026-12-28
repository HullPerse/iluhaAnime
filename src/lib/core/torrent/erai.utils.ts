import { createMatch, DEFAULT } from "@hullperse/hp_utils/match";
import type { TranslationKey } from "@/lib/locale/i18n.utils";
import type { EraiErrorCode } from "@/types/search/search";

const getErrorKey = createMatch({
  webview_open: "search.erai.err.webview.open",
  webview_save: "search.erai.err.webview.save",
  webview_not_found: "search.erai.err.webview.not.found",
  no_session: "search.erai.err.no.session",
  proxy_invalid: "search.erai.err.proxy.invalid",
  proxy_socks5_auth_unsupported: "search.erai.err.proxy.socks5.auth",
  network: "search.erai.err.network",
  [DEFAULT]: "search.erai.err.unknown",
} satisfies Record<EraiErrorCode, TranslationKey> & { [DEFAULT]?: TranslationKey });

export function mapError(raw: string, t: (key: TranslationKey) => string): string {
  const code = raw.split(":")[0].trim();

  return t(getErrorKey(code));
}
