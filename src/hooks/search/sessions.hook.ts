import { torrentApi } from "@/api/torrent.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { createDispatch } from "@hullperse/hp_utils/match";
import { useCell } from "@hullperse/hp_utils/react";
import { unwrapOr, withTimeout } from "@hullperse/hp_utils/result";
import { settingsAtoms } from "@/store/settings.store";
import type { SearchSessionsData, Source } from "@/types/search/search";

const SESSION_TIMEOUT_MS = 8000;

function withSessionTimeout(promise: Promise<boolean>): Promise<boolean> {
  return withTimeout(promise, SESSION_TIMEOUT_MS).then((result) => unwrapOr(result, false));
}

const NO_SESSIONS: SearchSessionsData = { rutracker: false, nekobt: false, erai: false };

const checkSession = createDispatch<[], Promise<SearchSessionsData>, Source>()
  .cases({
    rutracker: async () => ({
      ...NO_SESSIONS,
      rutracker: await withSessionTimeout(torrentApi.checkRutrackerSession()),
    }),
    nekobt: async () => ({
      ...NO_SESSIONS,
      nekobt: await withSessionTimeout(torrentApi.checkNekobtSession()),
    }),
    "erai-raws": async () => ({
      ...NO_SESSIONS,
      erai: await withSessionTimeout(torrentApi.checkEraiSession()),
    }),
    nyaa: async () => NO_SESSIONS,
    sukebei: async () => NO_SESSIONS,
  })
  .exhaustive();

export function useSearchSessions(source: Source) {
  const rutrackerProxy = useCell(settingsAtoms.searchProxyUrls)["rutracker"] ?? "";
  const nekobtProxy = useCell(settingsAtoms.searchProxyUrls)["nekobt"] ?? "";
  const eraiProxy = useCell(settingsAtoms.searchProxyUrls)["erai-raws"] ?? "";
  const authRequired = source === "rutracker" || source === "nekobt" || source === "erai-raws";
  const { data: sessions } = useAppQuery("slow", {
    queryKey: queryKeys.searchSessions(source, rutrackerProxy, nekobtProxy, eraiProxy),
    enabled: authRequired,
    queryFn: () => checkSession(source),
  });

  return {
    rutrackerAuth: sessions?.rutracker ?? false,
    nekobtAuth: sessions?.nekobt ?? false,
    eraiAuth: sessions?.erai ?? false,
  };
}
