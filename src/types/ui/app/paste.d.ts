import type { useI18n } from "@/hooks/i18n.hook";
import type { MangaLink } from "@/types/core/deeplink";
import type { TabId } from "@/types/ui/settings";

export interface PasteLinksOptions {
  isOnline: boolean;
  t: ReturnType<typeof useI18n>["t"];
  activeTab: TabId;
  goToTab: (tab: TabId) => void;
  openManga: (link: MangaLink) => void;
}
