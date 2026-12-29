import { useCallback } from "react";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { getMangaSources } from "@/api/manga.api";
import { useI18n } from "@/hooks/i18n.hook";
import { showError, showWarning } from "@/lib/core/ui/notification.utils";
import { mangaDetail, queueMangaCatalogLink } from "@/store/manga.store";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaLink } from "@/types/core/deeplink";
import type { TabId } from "@/types/ui/settings";

export function useOpenManga({
  isOnline,
  t,
  goToTab,
}: {
  isOnline: boolean;
  t: ReturnType<typeof useI18n>["t"];
  goToTab: (tab: TabId) => void;
}) {
  return useCallback<(link: MangaLink) => void>(
    (link: MangaLink) => {
      if (!settingsAtoms.mangaTabEnabled.get()) {
        showError(t("common.error"), t("anilist.details.link.invalid"));

        return;
      }

      if (!isOnline) {
        showWarning(t("network.offline.title"), t("network.action.unavailable"));

        return;
      }

      if ("filters" in link) queueMangaCatalogLink(link);
      else if (link.source === "ranobelib") {
        getMangaSources()
          .then((sources) => {
            if (sources.some(({ id, enabled }) => id === link.source && enabled)) {
              mangaDetail.set({ ...link, title: t("app.manga") });
            } else {
              showWarning(t("app.manga"), t("manga.novel.sourceDisabled"));
            }

            return undefined;
          })
          .catch((error: unknown) => {
            reportBackgroundError("manga.novel-link", error);
            showError(t("common.error"), t("manga.sources.loadFailed"));
          });
      } else mangaDetail.set({ ...link, title: t("app.manga") });
      goToTab("manga");
    },
    [goToTab, isOnline, t],
  );
}
