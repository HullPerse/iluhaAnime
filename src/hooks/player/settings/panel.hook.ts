import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useCallback, useState } from "react";

import { DEFAULT_PLAYER_CONFIG } from "@/store/player.store";
import { SETTINGS_TABS } from "@/lib/player/settings/options.utils";
import type { PlayerSettings, PlayerSettingsTab } from "@/types/player/video.player";

export function useSettingsPanel({
  onPatchSettings,
}: {
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
}) {
  const [tab, setTab] = useState<PlayerSettingsTab>("playback");
  const handleCheckboxChange = useCallback<(pauseNextEpisode: boolean) => void>(
    (pauseNextEpisode) => onPatchSettings({ pauseNextEpisode }),
    [onPatchSettings],
  );
  const handleClick = useCallback<() => void>(
    () => onPatchSettings({ ...DEFAULT_PLAYER_CONFIG }),
    [onPatchSettings],
  );
  const handleTabKeyDown = useCallback<(event: ReactKeyboardEvent<HTMLDivElement>) => void>(
    (event) => {
      const current = SETTINGS_TABS.findIndex((item) => item.id === tab);
      const last = SETTINGS_TABS.length - 1;
      const targetIndex =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? last
            : event.key === "ArrowLeft"
              ? current === 0
                ? last
                : current - 1
              : event.key === "ArrowRight"
                ? current === last
                  ? 0
                  : current + 1
                : null;

      if (targetIndex === null) return;
      const target = SETTINGS_TABS[targetIndex];

      if (!target) return;
      event.preventDefault();
      setTab(target.id);
    },
    [setTab, tab],
  );

  return {
    tab,
    setTab,
    handleCheckboxChange,
    handleClick,
    handleTabKeyDown,
  };
}
