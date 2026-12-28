import { humanizeChord } from "@/lib/core/hotkeys/chord.hotkeys.utils";
import { resolveKeybinds } from "@/lib/search/resolve.hotkeys.utils";
import type { KeybindOverride } from "@/types/search/resolve.hotkeys";

export function formatKeybindTitle(title: string, activeChord: string | null | undefined): string {
  if (!title || !activeChord) return title;
  const human = humanizeChord(activeChord);

  if (!human) return title;

  return `[${human}]: ${title}`;
}

export function activeChordForKeybind(
  overrides: Record<string, KeybindOverride>,
  keybindId: string,
): string | null {
  const row = resolveKeybinds(overrides).find((entry) => entry.entry.id === keybindId);

  return row?.activeChord ?? null;
}
