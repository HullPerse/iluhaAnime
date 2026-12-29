import { useCallback } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { ingestDeepLinks } from "@/lib/core/system/deeplink.utils";
import { showError, showWarning } from "@/lib/core/ui/notification.utils";
import {
  openAnimeDeepLink,
  openAuthDeepLink,
  openGiftDeepLink,
  openGiftLink,
  openNewsDeepLink,
  openStreamDeepLink,
  openTorrentDeepLink,
} from "@/store/deeplink.store";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaLink } from "@/types/core/deeplink";
import type { TabId } from "@/types/ui/settings";

export function useDeepLinkIngest({
  isOnline,
  t,
  goToTab,
  openManga,
}: {
  isOnline: boolean;
  t: ReturnType<typeof useI18n>["t"];
  goToTab: (tab: TabId) => void;
  openManga: (link: MangaLink) => void;
}) {
  const ingest = useCallback<(urls: unknown) => void>(
    (urls: unknown) => {
      ingestDeepLinks(
        urls,
        (link) => {
          if (!isOnline) {
            showWarning(t("network.offline.title"), t("network.action.unavailable"));

            return;
          }

          openAnimeDeepLink(link);
        },
        () => showError(t("common.error"), t("anilist.details.link.invalid")),
        (link) => {
          if (!settingsAtoms.torrentTabEnabled.get()) {
            showError(t("common.error"), t("anilist.details.link.invalid"));

            return;
          }

          openTorrentDeepLink(link);
          goToTab("torrent");
        },
        (link) => {
          openAuthDeepLink(link);
        },
        (link) => {
          if (!settingsAtoms.streamTabEnabled.get()) {
            showError(t("common.error"), t("anilist.details.link.invalid"));

            return;
          }

          if (!isOnline) {
            showWarning(t("network.offline.title"), t("network.action.unavailable"));

            return;
          }

          openStreamDeepLink(link);
          goToTab("stream");
        },
        (link) => {
          if (!settingsAtoms.newsTabEnabled.get()) {
            showError(t("common.error"), t("anilist.details.link.invalid"));

            return;
          }

          if (!isOnline) {
            showWarning(t("network.offline.title"), t("network.action.unavailable"));

            return;
          }

          openNewsDeepLink(link);
          goToTab("news");
        },
        (link) => {
          if (!settingsAtoms.collectionTabEnabled.get()) {
            showError(t("common.error"), t("anilist.details.link.invalid"));

            return;
          }

          openGiftDeepLink(link);
          goToTab("collection");
        },
        (link) => {
          if (!settingsAtoms.collectionTabEnabled.get()) {
            showError(t("common.error"), t("anilist.details.link.invalid"));

            return;
          }

          openGiftLink(link);
          goToTab("collection");
        },
        openManga,
      );
    },
    [isOnline, t, goToTab, openManga],
  );

  return { ingest };
}
