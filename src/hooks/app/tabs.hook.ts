import { useMemo } from "react";

import { visibleTabs } from "@/config/settings/tabs.config";
import { useI18n } from "@/hooks/i18n.hook";
import { markOfflineTabs } from "@/hooks/network.hook";
import type { TranslationKey } from "@/types/core/i18n";
import type { TabId } from "@/types/ui/settings";

export function useAppTabs({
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
}: {
  collectionTabEnabled: boolean;
  anilistTabEnabled: boolean;
  searchTabEnabled: boolean;
  torrentTabEnabled: boolean;
  playerTabEnabled: boolean;
  streamTabEnabled: boolean;
  mangaTabEnabled: boolean;
  newsTabEnabled: boolean;
  mainTabOrder: TabId[];
  t: ReturnType<typeof useI18n>["t"];
  isOnline: boolean;
}) {
  const tabs = useMemo<
    {
      disabledReason: string | undefined;
      label: string;
      id: TabId;
      key: TranslationKey;
      disabled: boolean;
    }[]
  >(
    () =>
      markOfflineTabs(
        visibleTabs({
          collectionTabEnabled,
          anilistTabEnabled,
          searchTabEnabled,
          torrentTabEnabled,
          playerTabEnabled,
          streamTabEnabled,
          mangaTabEnabled,
          newsTabEnabled,
          mainTabOrder,
        }).map((tab) => ({
          ...tab,
          label: t(tab.key),
        })),
        isOnline,
      ).map((tab) => ({
        ...tab,
        disabledReason: tab.disabled ? t("tabs.offlineUnavailable") : undefined,
      })),
    [
      anilistTabEnabled,
      collectionTabEnabled,
      isOnline,
      mainTabOrder,
      mangaTabEnabled,
      newsTabEnabled,
      playerTabEnabled,
      searchTabEnabled,
      streamTabEnabled,
      t,
      torrentTabEnabled,
    ],
  );

  return tabs;
}
