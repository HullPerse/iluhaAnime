import type { SettingsFindTab } from "@/types/core/find";

import type { TranslationKey } from "@/types/core/i18n";
import type { HighlightRange } from "@/types/search/search";

export type SettingsFindTab =
  | "general"
  | "notifications"
  | "search"
  | "torrent"
  | "proxy"
  | "zapret"
  | "diagnostics"
  | "theme"
  | "keybinds";

export type SettingsFindKind = "tab" | "section" | "setting";

export interface SettingsFindEntry {
  key: TranslationKey;
  tab: SettingsFindTab;
  sectionId: string;
  kind: SettingsFindKind;
}

export interface SettingsFindHit {
  entry: SettingsFindEntry;
  score: number;
  matchedRu: boolean;
  rangesRu: HighlightRange[];
}

export interface FindGroup {
  tab: SettingsFindTab;
  section: string;
  titleKey: TranslationKey;
  keys: readonly TranslationKey[];
}
