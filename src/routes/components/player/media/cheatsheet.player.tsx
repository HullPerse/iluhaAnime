import { KEYBINDS } from "@/config/settings/keybinds.config";
import type { KeybindDef } from "@/types/ui/keybinds";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { createMatch } from "@hullperse/hp_utils/match";
import { humanizeChord } from "@/lib/core/hotkeys/chord.hotkeys.utils";
import { activeChordForKeybind } from "@/lib/search/title.hotkeys.utils";
import { settingsAtoms } from "@/store/settings.store";

const CATEGORIES: KeybindDef["category"][] = ["playback", "navigation", "subtitles", "ui"];

const getCategoryLabel = createMatch<KeybindDef["category"]>().exhaustive({
  playback: "player.media.cheatsheet.playback",
  navigation: "player.media.cheatsheet.navigation",
  subtitles: "player.media.cheatsheet.subtitles",
  ui: "player.media.cheatsheet.ui",
});

function Cheatsheet() {
  const { t } = useI18n();
  const keybindOverrides = useCell(settingsAtoms.keybindOverrides);
  const screenshotChord = activeChordForKeybind(keybindOverrides, "screenshot.capture");

  return (
    <div className="flex flex-col gap-2">
      {CATEGORIES.map((category) => {
        const rows = KEYBINDS.filter((keybind) => keybind.category === category);

        if (rows.length === 0) return null;

        return (
          <div key={category} className="flex flex-col gap-0.5">
            <span className="text-hint text-xs font-bold tracking-wide uppercase">
              {t(getCategoryLabel(category))}
            </span>
            {rows.map((keybind) => (
              <div
                key={`${keybind.action}-${keybind.keys}`}
                className="flex items-center justify-between gap-3"
              >
                <span className="windows95-border bg-field px-1 text-xs whitespace-nowrap">
                  {keybind.keys}
                </span>
                <span className="truncate text-xs">{t(keybind.description)}</span>
              </div>
            ))}
            {category === "ui" && screenshotChord !== null && (
              <div className="flex items-center justify-between gap-3">
                <span className="windows95-border bg-field px-1 text-xs whitespace-nowrap">
                  {humanizeChord(screenshotChord)}
                </span>
                <span className="truncate text-xs">{t("screenshot.title")}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default Cheatsheet;
