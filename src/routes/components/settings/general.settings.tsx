import type { TorrentCoverMode } from "@/types/ui/settings";
import MainTabsSettings from "@/routes/components/settings/main.tabs.settings";
import { useCallback, useState } from "react";

import { systemApi } from "@/api/system.api";
import { ConfirmDialog } from "@/components/shared/confirm.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import { DEFAULT_SETTINGS } from "@/config/settings/settings.defaults.config";
import { useI18n } from "@/hooks/i18n.hook";
import { applyWindowChrome } from "@/lib/core/system/window.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt, attemptSync } from "@hullperse/hp_utils/attempt";
import { useUserAnilistData } from "@/hooks/anilist/user.data.hook";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

import SettingsMedia from "@/routes/components/settings/media.settings";
import { SectionResetButton } from "@/routes/components/settings/reset.settings";
import ScreenshotSettings from "@/routes/components/settings/screenshot.settings";
import { KeyboardSettings } from "@/routes/components/settings/keyboard.settings";

const handlePatchSettings: (value: "essentials" | "github" | "github-mirror") => void = (value) =>
  patchSettings({ ffmpegSource: value });
const handleChange: (v: boolean) => void = (v) => patchSettings({ fastLaunch: v });
const handleCheckboxChange: (v: boolean) => void = (v) => patchSettings({ rememberLastTab: v });
const handleSelectChange: (value: TorrentCoverMode) => void = (value) =>
  patchSettings({ torrentCoverMode: value, torrentCoverModeManual: true });

function SettingsGeneral() {
  const discordRpcEnabled = useCell(settingsAtoms.discordRpcEnabled);
  const parseTitlesPlayer = useCell(settingsAtoms.parseTitlesPlayer);
  const parseTitlesTorrent = useCell(settingsAtoms.parseTitlesTorrent);
  const parseTitlesSearch = useCell(settingsAtoms.parseTitlesSearch);
  const coverMode = useCell(settingsAtoms.torrentCoverMode);
  const { user: anilistUser } = useUserAnilistData();
  const minimizeToTray = useCell(settingsAtoms.minimizeToTray);
  const fastLaunch = useCell(settingsAtoms.fastLaunch);
  const rememberLastTab = useCell(settingsAtoms.rememberLastTab);
  const ffmpegSource = useCell(settingsAtoms.ffmpegSource);
  const { t } = useI18n();
  const [pendingClear, setPendingClear] = useState<boolean>(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleClick = useCallback<() => void>(() => {
    setResetError(null);
    setPendingClear(true);
  }, [setResetError, setPendingClear]);
  const handleConfirm = useCallback<() => Promise<void>>(async () => {
    const [, error] = await attempt(systemApi.resetData());

    if (error) {
      setResetError(error.message);

      return;
    }

    attemptSync(() => {
      for (const key of [
        "settings",
        "searchState",
        "themeState",
        "lastSaveDir",
        "cache",
        "categories",
        "collection-ui",
        "anilistFriends",
        "anilistReleaseObservations",
        "notifications",
        "lobbyConnections",
        "sessionIdentity",
        "animeIndexSyncKey",
      ]) {
        localStorage.removeItem(key);
      }
    });
    await applyWindowChrome(DEFAULT_SETTINGS);
    window.location.reload();
  }, [setResetError]);
  const handleSetPendingClear = useCallback<() => void>(
    () => setPendingClear(false),
    [setPendingClear],
  );
  const handleClose = useCallback<() => void>(() => setPendingClear(false), [setPendingClear]);

  return (
    <div className="flex flex-col gap-3">
      <renderParts.part1
        t={t}
        ffmpegSource={ffmpegSource}
        fastLaunch={fastLaunch}
        rememberLastTab={rememberLastTab}
        minimizeToTray={minimizeToTray}
      />

      <renderParts.part2
        t={t}
        parseTitlesPlayer={parseTitlesPlayer}
        parseTitlesTorrent={parseTitlesTorrent}
        parseTitlesSearch={parseTitlesSearch}
        coverMode={coverMode}
        anilistUser={anilistUser}
        discordRpcEnabled={discordRpcEnabled}
      />

      <renderParts.part3
        t={t}
        handleClick={handleClick}
        pendingClear={pendingClear}
        resetError={resetError}
        handleConfirm={handleConfirm}
        handleSetPendingClear={handleSetPendingClear}
        handleClose={handleClose}
      />
    </div>
  );
}

export default SettingsGeneral;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };

function renderPart1({
  t,
  ffmpegSource,
  fastLaunch,
  rememberLastTab,
  minimizeToTray,
}: {
  t: ReturnType<typeof useI18n>["t"];
  ffmpegSource: "essentials" | "github" | "github-mirror";
  fastLaunch: boolean;
  rememberLastTab: boolean;
  minimizeToTray: boolean;
}) {
  return (
    <>
      <section className="ui-panel" data-find-section="general.ffmpeg">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.ffmpeg.source")}</span>
          <SectionResetButton sectionId="general.ffmpeg" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text flex items-center text-xs font-bold">
              {t("settings.ffmpeg.source")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <Select
                value={ffmpegSource}
                onChange={handlePatchSettings}
                options={[
                  { value: "essentials", label: t("settings.ffmpeg.source.essentials") },
                  { value: "github", label: t("settings.ffmpeg.source.github") },
                  { value: "github-mirror", label: t("settings.ffmpeg.source.mirror") },
                ]}
                className="w-52"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="ui-panel" data-find-section="general.tabs">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.tabs")}</span>
          <SectionResetButton sectionId="general.tabs" />
        </div>
        <MainTabsSettings />
      </section>

      <section className="ui-panel" data-find-section="general.startup">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.startup")}</span>
          <SectionResetButton sectionId="general.startup" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1 min-[560px]:grid-cols-[140px_1fr]">
            <span />
            <div className="flex flex-col gap-4">
              <div className="group flex items-center gap-1">
                <label className="windows95-text text-text flex cursor-pointer items-center gap-1.5 select-none">
                  <Checkbox checked={fastLaunch} onChange={handleChange} />
                  <span className="text-xs">{t("settings.startup.fastLaunch")}</span>
                </label>
              </div>
              <div className="group flex items-center gap-1">
                <label className="windows95-text text-text flex cursor-pointer items-center gap-1.5 select-none">
                  <Checkbox checked={rememberLastTab} onChange={handleCheckboxChange} />
                  <span className="text-xs">{t("settings.startup.rememberLastTab")}</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      </section>

      <KeyboardSettings />

      <section className="ui-panel" data-find-section="general.window">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.window")}</span>
          <SectionResetButton sectionId="general.window" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text flex items-center text-xs font-bold">
              {t("settings.window")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <label className="windows95-text text-text flex cursor-pointer items-center gap-1.5 select-none">
                <Checkbox
                  checked={minimizeToTray}
                  onChange={(v) => patchSettings({ minimizeToTray: v })}
                />
                <span className="text-xs">{t("settings.tray.minimize")}</span>
              </label>
            </div>
          </div>
        </div>
      </section>

      <SettingsMedia />

      <ScreenshotSettings />
    </>
  );
}

function renderPart2({
  t,
  parseTitlesPlayer,
  parseTitlesTorrent,
  parseTitlesSearch,
  coverMode,
  anilistUser,
  discordRpcEnabled,
}: {
  t: ReturnType<typeof useI18n>["t"];
  parseTitlesPlayer: boolean;
  parseTitlesTorrent: boolean;
  parseTitlesSearch: boolean;
  coverMode: import("@/types/ui/settings").TorrentCoverMode;
  anilistUser: import("@/types/anilist/anilist").AniUser | null;
  discordRpcEnabled: boolean;
}) {
  return (
    <>
      <section className="ui-panel" data-find-section="general.parse">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.parse.titles")}</span>
          <SectionResetButton sectionId="general.parse" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text text-xs font-bold">
              {t("settings.parse.titles")}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="group flex items-center gap-1">
                <label className="windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
                  <Checkbox
                    checked={parseTitlesPlayer}
                    onChange={(v) => {
                      patchSettings({ parseTitlesPlayer: v });
                    }}
                  />
                  <span>{t("settings.parse.player")}</span>
                </label>
              </div>
              <div className="group flex items-center gap-1">
                <label className="windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
                  <Checkbox
                    checked={parseTitlesTorrent}
                    onChange={(v) => {
                      patchSettings({ parseTitlesTorrent: v });
                    }}
                  />
                  <span>{t("settings.parse.torrent")}</span>
                </label>
              </div>
              <div className="group flex items-center gap-1">
                <label className="windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
                  <Checkbox
                    checked={parseTitlesSearch}
                    onChange={(v) => {
                      patchSettings({ parseTitlesSearch: v });
                    }}
                  />
                  <span>{t("settings.parse.search")}</span>
                </label>
              </div>
              <div className="group flex min-w-0 flex-col gap-0.5">
                <span className="windows95-text text-text text-xs">
                  {t("settings.torrent.covers")}
                </span>
                <div className="flex items-center gap-1">
                  <Select
                    value={coverMode}
                    onChange={handleSelectChange}
                    options={[
                      { value: "off", label: t("settings.torrent.covers.off") },
                      { value: "pages", label: t("settings.torrent.covers.pages") },
                      { value: "full", label: t("settings.torrent.covers.full") },
                    ]}
                    className="w-52"
                    label={t("settings.torrent.covers")}
                  />
                </div>
                {!anilistUser && (
                  <span className="text-hint text-xs">{t("settings.torrent.covers.login")}</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="ui-panel" data-find-section="general.rpc">
        <div className="ui-titlebar group flex items-center justify-between gap-1">
          <span className="text-title-text font-bold">{t("settings.rpc.title")}</span>
          <SectionResetButton sectionId="general.rpc" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]">
            <span className="windows95-text text-text text-xs font-bold">
              {t("settings.rpc.title")}
            </span>
            <div className="group flex min-w-0 items-center gap-1">
              <label className="windows95-text text-text flex cursor-pointer items-center gap-2 select-none">
                <Checkbox
                  checked={discordRpcEnabled}
                  onChange={(v) => {
                    patchSettings({ discordRpcEnabled: v });
                  }}
                />
                <span>{t("settings.rpc.enabled")}</span>
              </label>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function renderPart3({
  t,
  handleClick,
  pendingClear,
  resetError,
  handleConfirm,
  handleSetPendingClear,
  handleClose,
}: {
  t: ReturnType<typeof useI18n>["t"];
  handleClick: () => void;
  pendingClear: boolean;
  resetError: string | null;
  handleConfirm: () => Promise<void>;
  handleSetPendingClear: () => void;
  handleClose: () => void;
}) {
  return (
    <>
      <div
        className="grid grid-cols-1 gap-x-3 gap-y-1.5 min-[560px]:grid-cols-[140px_1fr]"
        data-find-section="general.reset"
      >
        <span className="windows95-text text-destructive text-xs font-bold">
          {t("settings.reset.data")}
        </span>
        <div className="flex flex-col gap-1">
          <Button variant="destructive" className="w-fit" onClick={handleClick}>
            {t("settings.reset.button")}
          </Button>
        </div>
      </div>

      {pendingClear && (
        <ConfirmDialog
          open
          title={t("settings.reset.title")}
          message={resetError ?? t("settings.reset.message")}
          confirmLabel={t("common.delete")}
          variant="destructive"
          onConfirm={handleConfirm}
          onCancel={handleSetPendingClear}
          onClose={handleClose}
        />
      )}
    </>
  );
}
