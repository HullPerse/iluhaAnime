import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";

import { useCell } from "@hullperse/hp_utils/react";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { systemApi } from "@/api/system.api";
import { visibleTabs } from "@/config/settings/tabs.config";
import { tabIdFromPath, tabPathFromId } from "@/config/settings/tab.paths.config";
import { useDeepLinkIngest } from "@/hooks/app/deeplink/ingest.hook";
import { useDeepLinkTargets } from "@/hooks/app/deeplink/targets.hook";
import { useTabKeys } from "@/hooks/app/keys.hook";
import { useOpenManga } from "@/hooks/app/manga.hook";
import { useNotifyEvents } from "@/hooks/app/notify/events.hook";
import { useNotifySync } from "@/hooks/app/notify/sync.hook";
import { usePasteLinks } from "@/hooks/app/paste.hook";
import { useReleasePoll } from "@/hooks/app/poll.hook";
import { useRootSettings } from "@/hooks/app/root.hook";
import { useSearchEffects } from "@/hooks/app/search.hook";
import { useAppTabs } from "@/hooks/app/tabs.hook";
import { useAppUpdate } from "@/hooks/app/update.hook";
import { usePrepareCardsPacks } from "@/hooks/cards/prepare.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useMangaBgRefresh } from "@/hooks/manga/background.refresh.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { DEEP_LINK_EVENT } from "@/lib/core/system/deeplink.utils";
import { settingsAtoms } from "@/store/settings.store";
import { closeUpdatePrompt } from "@/store/update.store";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import type { TabId } from "@/types/ui/settings";

export function useApp() {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const goToTab = useCallback<(tab: TabId) => void>(
    (tab: TabId) => {
      navigate({ to: tabPathFromId(tab) });
    },
    [navigate],
  );

  const collectionTabEnabled = useCell(settingsAtoms.collectionTabEnabled);
  useMangaBgRefresh();
  usePrepareCardsPacks(collectionTabEnabled);
  const anilistTabEnabled = useCell(settingsAtoms.anilistTabEnabled);
  const searchTabEnabled = useCell(settingsAtoms.searchTabEnabled);
  const torrentTabEnabled = useCell(settingsAtoms.torrentTabEnabled);
  const playerTabEnabled = useCell(settingsAtoms.playerTabEnabled);
  const streamTabEnabled = useCell(settingsAtoms.streamTabEnabled);
  const mangaTabEnabled = useCell(settingsAtoms.mangaTabEnabled);
  const newsTabEnabled = useCell(settingsAtoms.newsTabEnabled);
  const mainTabOrder = useCell(settingsAtoms.mainTabOrder);
  const rememberLastTab = useCell(settingsAtoms.rememberLastTab);
  const urlTab = tabIdFromPath(pathname) ?? "search";
  const activeTab = rememberLastTab ? urlTab : "search";
  const enableAnimations = useCell(settingsAtoms.enableAnimations);
  const retroStyle = useCell(settingsAtoms.retroStyle);
  const uiDensity = useCell(settingsAtoms.uiDensity);
  const scrollFade = useCell(settingsAtoms.scrollFade);
  const customScrollbar = useCell(settingsAtoms.customScrollbar);
  const anilistReleaseNotices = useCell(settingsAtoms.anilistReleaseNotifications);
  const anilistPollIntvMin = useCell(settingsAtoms.anilistPollIntervalMin);

  const tabs = useAppTabs({
    collectionTabEnabled,
    anilistTabEnabled,
    searchTabEnabled,
    torrentTabEnabled,
    playerTabEnabled,
    streamTabEnabled,
    mangaTabEnabled,
    newsTabEnabled,
    mainTabOrder,
    t,
    isOnline,
  });
  const { update, updatePromptOpen } = useAppUpdate();

  useRootSettings({
    enableAnimations,
    scrollFade,
    retroStyle,
    uiDensity,
    customScrollbar,
  });

  useEffect(() => {
    const isUsable = tabs.some((tab) => tab.id === activeTab && !tab.disabled);

    if (isUsable || tabs.length === 0) return;
    const fallback = (tabs.find((tab) => !tab.disabled) ?? tabs[0]).id;

    if (fallback !== activeTab) goToTab(fallback);
  }, [activeTab, tabs, goToTab]);

  const isInitial = useRef<boolean>(true);
  useEffect(() => {
    if (!rememberLastTab && isInitial.current) {
      isInitial.current = false;

      if (urlTab !== "search") {
        goToTab("search");
      }
    }
  }, [rememberLastTab, urlTab, goToTab]);

  const altDigitDefs: ResolvedHotkeyDef<TabId>[] = visibleTabs({
    collectionTabEnabled,
    anilistTabEnabled,
    searchTabEnabled,
    torrentTabEnabled,
    playerTabEnabled,
    streamTabEnabled,
    mangaTabEnabled,
    newsTabEnabled,
    mainTabOrder,
  }).map((tab, index) => ({
    id: tab.id,
    chord: `alt+Digit${index + 1}`,
    repeat: "once",
    keybindId: `tab.${tab.id}`,
  }));

  useTabKeys({ altDigitDefs, isOnline, t, goToTab });
  useSearchEffects({ isOnline, goToTab });
  useNotifyEvents({ t });

  const openManga = useOpenManga({ isOnline, t, goToTab });

  const { ingest } = useDeepLinkIngest({ isOnline, t, goToTab, openManga });

  useEffect(() => {
    let disposed = false;
    systemApi
      .takePendingDeepLinks()
      .then((urls) => {
        if (!disposed) ingest(urls);

        return null;
      })
      .catch((error) => reportBackgroundError("deeplink.take-pending", error));

    return () => {
      disposed = true;
    };
  }, [ingest]);

  useTauriEvent<string[]>(
    DEEP_LINK_EVENT,
    (event) => {
      ingest(event.payload);
    },
    { errorTag: "deeplink" },
  );

  usePasteLinks({ isOnline, t, activeTab, goToTab, openManga });
  useDeepLinkTargets({ isOnline, goToTab });
  useReleasePoll({
    isOnline,
    anilistPollIntvMin,
    anilistReleaseNotices,
    anilistTabEnabled,
    t,
  });
  useNotifySync();

  return {
    tabs,
    update,
    updatePromptOpen,
    closeUpdatePrompt,
  };
}
