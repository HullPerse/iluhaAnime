import { keysOf } from "@/lib/core/hotkeys/keys.of.utils";
import type { TabId } from "@/types/ui/settings";
import type { TabPath } from "@/types/ui/tab.paths";

export const TAB_PATHS: Record<TabId, TabPath> = {
  search: "/",
  torrent: "/torrent",
  player: "/player",
  anilist: "/anilist",
  collection: "/collection",
  settings: "/settings",
  stream: "/stream",
  manga: "/manga",
  news: "/news",
};

export function tabPathFromId(tab: TabId): TabPath {
  return TAB_PATHS[tab];
}

export function tabIdFromPath(pathname: string): TabId | undefined {
  return keysOf(TAB_PATHS).find((tab) => TAB_PATHS[tab] === pathname);
}
