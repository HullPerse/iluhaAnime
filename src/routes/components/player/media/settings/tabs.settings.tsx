import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { cn } from "cn";

import { Button } from "@/components/ui/button.component";
import type { useI18n } from "@/hooks/i18n.hook";
import { SETTINGS_TABS } from "@/lib/player/settings/options.utils";
import type { PlayerSettingsTab } from "@/types/player/video.player";

function PlayerSettingsTabs({
  tab,
  setTab,
  handleTabKeyDown,
  t,
}: {
  tab: PlayerSettingsTab;
  setTab: (tab: PlayerSettingsTab) => void;
  handleTabKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <div
      role="tablist"
      aria-label={t("player.media.panel.settings")}
      tabIndex={0}
      className="border-muted focus-visible:outline-text flex flex-wrap items-end gap-1 border-b-2 focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
      onKeyDown={handleTabKeyDown}
    >
      {SETTINGS_TABS.map((item) => {
        const selected = tab === item.id;

        return (
          <Button
            key={item.id}
            role="tab"
            id={`player-settings-tab-${item.id}`}
            aria-selected={selected}
            aria-controls="player-settings-panel"
            tabIndex={-1}
            disabled={selected}
            className={cn(
              "h-6 px-2 text-xs",
              selected
                ? "windows95-active-border bg-primary font-bold disabled:opacity-100 disabled:border-t-win-highlight disabled:border-l-win-highlight disabled:border-b-muted disabled:border-r-muted"
                : "windows95-border bg-primary/70",
            )}
            onClick={(event) => {
              setTab(item.id);
              event.currentTarget.parentElement?.focus();
            }}
          >
            {t(item.labelKey)}
          </Button>
        );
      })}
    </div>
  );
}

export default PlayerSettingsTabs;
