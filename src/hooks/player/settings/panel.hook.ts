import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useCallback, useState } from "react";

import type { useI18n } from "@/hooks/i18n.hook";
import { DEFAULT_PLAYER_CONFIG } from "@/store/player.store";
import { SETTINGS_TABS } from "@/lib/player/settings/options.utils";
import type {
  EndOfFileMode,
  HwdecMode,
  PlayerCabinetId,
  PlayerModeId,
  PlayerProfileId,
  PlayerSettings,
  PlayerSettingsTab,
  SeekMode,
} from "@/types/player/video.player";

export function useSettingsPanel({
  t,
  onPatchSettings,
  onHwdec,
  onSeekMode,
  onEofMode,
  onProfile,
}: {
  t: ReturnType<typeof useI18n>["t"];
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
  onHwdec: (mode: HwdecMode) => void;
  onSeekMode: (mode: SeekMode) => void;
  onEofMode: (mode: EndOfFileMode) => void;
  onProfile: (profile: PlayerProfileId) => void;
}) {
  const [tab, setTab] = useState<PlayerSettingsTab>("screen");
  const handlePatchSettings = useCallback<(loupeMode: "off" | "native" | "shader") => void>(
    (loupeMode) => onPatchSettings({ loupeMode }),
    [onPatchSettings],
  );
  const handleChange = useCallback<(value: PlayerModeId) => void>(
    (value) => onPatchSettings({ playerMode: value }),
    [onPatchSettings],
  );
  const handleSelectChange = useCallback<(value: PlayerCabinetId) => void>(
    (value) => onPatchSettings({ cabinet: value }),
    [onPatchSettings],
  );
  const handleHwdec = useCallback<(value: HwdecMode) => void>((value) => onHwdec(value), [onHwdec]);
  const handleSeekMode = useCallback<(value: SeekMode) => void>(
    (value) => onSeekMode(value),
    [onSeekMode],
  );
  const handleEofMode = useCallback<(value: EndOfFileMode) => void>(
    (value) => onEofMode(value),
    [onEofMode],
  );
  const handleCheckboxChange = useCallback<(pauseNextEpisode: boolean) => void>(
    (pauseNextEpisode) => onPatchSettings({ pauseNextEpisode }),
    [onPatchSettings],
  );
  const handleformat = useCallback<(value: number) => string>(
    (value) =>
      value === 0
        ? t("player.media.settings.fade.off")
        : t("player.media.settings.fade.seconds", { value }),
    [t],
  );
  const handleProfile = useCallback<(value: PlayerProfileId) => void>(
    (value) => onProfile(value),
    [onProfile],
  );
  const handleT = useCallback<(value: number) => string>(
    (value) =>
      t("player.media.settings.chapter.offset.seconds", {
        value: value > 0 ? `+${value}` : String(value),
      }),
    [t],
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
    handlePatchSettings,
    handleChange,
    handleSelectChange,
    handleHwdec,
    handleSeekMode,
    handleEofMode,
    handleCheckboxChange,
    handleformat,
    handleProfile,
    handleT,
    handleClick,
    handleTabKeyDown,
  };
}
