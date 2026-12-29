import { useEffect } from "react";

import { deeplinkAtoms, subscribeDeepLink } from "@/store/deeplink.store";
import { settingsAtoms } from "@/store/settings.store";
import type { TabId } from "@/types/ui/settings";

export function useDeepLinkTargets({
  isOnline,
  goToTab,
}: {
  isOnline: boolean;
  goToTab: (tab: TabId) => void;
}) {
  useEffect(() => {
    const switchToAnilist = () => {
      if (!isOnline) return;

      if (!settingsAtoms.anilistTabEnabled.get()) return;
      goToTab("anilist");
    };

    if (deeplinkAtoms.target.get()) switchToAnilist();
    let previousTarget = deeplinkAtoms.target.get();

    return subscribeDeepLink(() => {
      const next = deeplinkAtoms.target.get();

      if (next && next !== previousTarget) switchToAnilist();
      previousTarget = next;
    });
  }, [isOnline, goToTab]);

  useEffect(() => {
    const switchToStream = () => {
      if (!settingsAtoms.streamTabEnabled.get()) return;
      goToTab("stream");
    };

    if (deeplinkAtoms.streamTarget.get()) switchToStream();
    let previousStream = deeplinkAtoms.streamTarget.get();

    return subscribeDeepLink(() => {
      const next = deeplinkAtoms.streamTarget.get();

      if (next && next !== previousStream) switchToStream();
      previousStream = next;
    });
  }, [goToTab]);

  useEffect(() => {
    const switchToCollection = () => {
      if (!settingsAtoms.collectionTabEnabled.get()) return;
      goToTab("collection");
    };

    if (deeplinkAtoms.giftTarget.get()) switchToCollection();
    let previousGift = deeplinkAtoms.giftTarget.get();

    return subscribeDeepLink(() => {
      const next = deeplinkAtoms.giftTarget.get();

      if (next && next !== previousGift) switchToCollection();
      previousGift = next;
    });
  }, [goToTab]);

  useEffect(() => {
    const switchToNews = () => {
      if (!settingsAtoms.newsTabEnabled.get()) return;
      goToTab("news");
    };

    if (deeplinkAtoms.newsTarget.get()) switchToNews();
    let previousNews = deeplinkAtoms.newsTarget.get();

    return subscribeDeepLink(() => {
      const next = deeplinkAtoms.newsTarget.get();

      if (next && next !== previousNews) switchToNews();
      previousNews = next;
    });
  }, [goToTab]);

  useEffect(() => {
    const switchToAnilist = () => {
      if (!isOnline) return;

      if (!settingsAtoms.anilistTabEnabled.get()) return;
      goToTab("anilist");
    };

    if (deeplinkAtoms.authTarget.get()) switchToAnilist();
    let previousAuth = deeplinkAtoms.authTarget.get();

    return subscribeDeepLink(() => {
      const next = deeplinkAtoms.authTarget.get();

      if (next && next !== previousAuth) switchToAnilist();
      previousAuth = next;
    });
  }, [isOnline, goToTab]);
}
