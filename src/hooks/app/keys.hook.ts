import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { isOfflineDisabledTab } from "@/hooks/network.hook";
import { showWarning } from "@/lib/core/ui/notification.utils";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import type { TabId } from "@/types/ui/settings";

export function useTabKeys({
  altDigitDefs,
  isOnline,
  t,
  goToTab,
}: {
  altDigitDefs: ResolvedHotkeyDef<TabId>[];
  isOnline: boolean;
  t: ReturnType<typeof useI18n>["t"];
  goToTab: (tab: TabId) => void;
}) {
  useResolvedHotkeys<TabId>(altDigitDefs, {
    onAction: (tab) => {
      if (!isOnline && isOfflineDisabledTab(tab)) {
        showWarning(t("network.offline.title"), t("network.action.unavailable"));

        return;
      }

      goToTab(tab);
    },
  });
}
