import type { HotkeyChord } from "@/types/core/chord.hotkeys";

export type LiveModifiers = Pick<HotkeyChord, "ctrl" | "shift" | "alt" | "meta">;
