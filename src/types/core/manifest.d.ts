import type { HotkeyDef } from "@/types/core/chord.hotkeys";
import type { TranslationKey } from "@/types/core/i18n";

export type KeybindScope =
  | "global"
  | "settings"
  | "player"
  | "vim"
  | "find"
  | "menu"
  | "tree"
  | "manga-reader";

type KeybindMode = "base" | "vim";

type KeybindCategory =
  | "navigation"
  | "playback"
  | "subtitles"
  | "interface"
  | "search"
  | "screenshot"
  | "vim";

export interface KeybindManifestEntry extends HotkeyDef {
  scope: KeybindScope;
  mode: KeybindMode;
  description: TranslationKey;
  category: KeybindCategory;
}
