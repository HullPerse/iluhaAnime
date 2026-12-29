import type { KeybindScope } from "@/types/core/manifest";
import type { ResolvedKeybind } from "@/types/search/resolve.hotkeys";
import type { ScopeFilter } from "@/types/ui/keybind.scope";

export interface KeybindGroup {
  scope: KeybindScope;
  rows: ResolvedKeybind[];
}

export interface KeybindPreview {
  forId: string;
  chord: string;
}

export interface KeybindConflict {
  name: string;
  scope: string;
}

export interface ScopeOption {
  value: ScopeFilter;
  label: string;
}
