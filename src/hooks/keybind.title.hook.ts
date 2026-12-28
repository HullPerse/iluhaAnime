import { useMemo } from "react";

import { humanizeChord } from "@/lib/core/hotkeys/chord.hotkeys.utils";
import { activeChordForKeybind, formatKeybindTitle } from "@/lib/search/title.hotkeys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { settingsAtoms } from "@/store/settings.store";

export function useKeybindTitle(title: string, keybindId: string): string {
  const overrides = useCell(settingsAtoms.keybindOverrides);

  return useMemo<string>(
    () => formatKeybindTitle(title, activeChordForKeybind(overrides, keybindId)),
    [title, overrides, keybindId],
  );
}

export function useKeybindChord(keybindId: string): string | null {
  const overrides = useCell(settingsAtoms.keybindOverrides);

  return useMemo<string | null>(() => {
    const chord = activeChordForKeybind(overrides, keybindId);

    return chord ? humanizeChord(chord) : null;
  }, [overrides, keybindId]);
}
