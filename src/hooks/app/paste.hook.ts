import { useEffect } from "react";

import { isEditablePasteTarget, parsePastedLink } from "@/lib/core/system/deeplink.utils";
import { showError, showWarning } from "@/lib/core/ui/notification.utils";
import {
  openAnimeDeepLink,
  openGiftDeepLink,
  openGiftLink,
  openMagnetDeepLink,
  openNewsDeepLink,
  openStreamDeepLink,
  openTorrentDeepLink,
} from "@/store/deeplink.store";
import { settingsAtoms } from "@/store/settings.store";
import type { PastedLink } from "@/types/core/deeplink";
import type { PasteLinksOptions } from "@/types/ui/app/paste";

export function usePasteLinks({ isOnline, t, activeTab, goToTab, openManga }: PasteLinksOptions) {
  useEffect(() => {
    const ensureTab = (enabled: boolean): boolean => {
      if (!enabled) {
        showError(t("common.error"), t("anilist.details.link.invalid"));

        return false;
      }

      if (!isOnline) {
        showWarning(t("network.offline.title"), t("network.action.unavailable"));

        return false;
      }

      return true;
    };

    const ensureTorrentTab = (): boolean => {
      if (!settingsAtoms.torrentTabEnabled.get()) {
        showError(t("common.error"), t("anilist.details.link.invalid"));

        return false;
      }

      goToTab("torrent");

      return true;
    };

    const openGift = (link: Parameters<typeof openGiftDeepLink>[0]): void => {
      if (!settingsAtoms.collectionTabEnabled.get()) {
        showError(t("common.error"), t("anilist.details.link.invalid"));

        return;
      }

      goToTab("collection");
      openGiftDeepLink(link);
    };

    const openGiftReceipt = (link: Parameters<typeof openGiftLink>[0]): void => {
      if (!settingsAtoms.collectionTabEnabled.get()) {
        showError(t("common.error"), t("anilist.details.link.invalid"));

        return;
      }

      openGiftLink(link);
      goToTab("collection");
    };

    const openGiftPasted = (link: Extract<PastedLink, { kind: "gift" | "gift-receipt" }>): void => {
      if (link.kind === "gift") openGift(link.link);
      else openGiftReceipt(link.link);
    };

    const rejectInvalidPaste = (event: ClipboardEvent): void => {
      if (activeTab !== "anilist" && activeTab !== "torrent") return;
      event.preventDefault();
      showError(t("common.error"), t("anilist.details.link.invalid"));
    };

    const handler = (event: ClipboardEvent) => {
      if (event.defaultPrevented) return;

      if (isEditablePasteTarget(event.target)) return;
      const text = event.clipboardData?.getData("text") ?? "";
      const parsed = parsePastedLink(text);

      if (!parsed) return;

      if (parsed === "invalid") {
        rejectInvalidPaste(event);

        return;
      }

      event.preventDefault();

      if (parsed.kind === "anime") {
        if (!ensureTab(settingsAtoms.anilistTabEnabled.get())) return;
        openAnimeDeepLink(parsed.link);
      } else if (parsed.kind === "manga") {
        openManga(parsed.link);
      } else if (parsed.kind === "stream") {
        if (!ensureTab(settingsAtoms.streamTabEnabled.get())) return;
        openStreamDeepLink(parsed.link);
        goToTab("stream");
      } else if (parsed.kind === "news") {
        if (!ensureTab(settingsAtoms.newsTabEnabled.get())) return;
        openNewsDeepLink(parsed.link);
        goToTab("news");
      } else if (parsed.kind === "gift" || parsed.kind === "gift-receipt") {
        openGiftPasted(parsed);
      } else if (parsed.kind === "torrent") {
        if (!ensureTorrentTab()) return;
        openTorrentDeepLink(parsed.link);
      } else if (parsed.kind === "magnet") {
        if (!ensureTorrentTab()) return;
        openMagnetDeepLink(parsed.magnet);
      }
    };

    window.addEventListener("paste", handler);

    return () => window.removeEventListener("paste", handler);
  }, [isOnline, t, activeTab, goToTab, openManga]);
}
