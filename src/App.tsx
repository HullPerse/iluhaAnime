import type { MouseEvent as ReactMouseEvent } from "react";
import { reorderMainTabs } from "@/lib/ui/tabs.utils";
import { useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { openPath } from "@tauri-apps/plugin-opener";
import { useEffect, useRef } from "react";
import { DbScreen } from "@/components/shared/db/screen.db";
import { SplashScreen } from "@/components/shared/splash/screen.splash";
import { tabIdFromPath, tabPathFromId } from "@/config/settings/tab.paths.config";
import { useApp } from "@/hooks/app.hook";
import { useDiscordPresence } from "@/hooks/discord.presence.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useDayNightScheduler } from "@/hooks/schedule.hook";
import { usePlayerPrewarm } from "@/hooks/player/prewarm.hook";
import { useEnsureAnimeIndex, usePrewarmSpellIndex } from "@/hooks/search/anime.index.hook";
import { useSplashStages } from "@/hooks/splash.hook";
import { prefetchStreamConsts, usePrewarmHistory } from "@/hooks/stream/catalog.hook";
import { useTray } from "@/hooks/tray.hook";
import { useVimMode } from "@/hooks/vim.mode.hook";
import { isCurrentSessionSafe } from "@/lib/core/system/report.utils";
import { markStartup, reportStartup } from "@/lib/core/system/startup.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { createMatch } from "@hullperse/hp_utils/match";
import { getLastSettingsTab } from "@/lib/ui/settings.tab.utils";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { useCoverModeSync } from "@/hooks/anilist/user.data.hook";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { themeAtoms } from "@/store/theme.store";
import type { TabId } from "@/types/ui/settings";
import PageFindBar from "@/components/shared/keyboard/find.bar.keyboard";
import KeyboardHintOverlay from "@/components/shared/keyboard/overlay.keyboard";
import OfflineBanner from "@/components/shared/network/offline.banner.component";
import NotificationToasts from "@/components/shared/notification/toasts.notification";
import NotificationTray from "@/components/shared/notification/tray.notification";
import StatusBar from "@/components/shared/status.component";
import Tabs from "@/components/shared/tabs.component";
import TitleBar from "@/components/shared/titlebar.component";
import { TorrentRuntime } from "@/components/shared/shell/torrent.runtime.shell";
import { ShellOverlays } from "@/components/shared/shell/overlays.shell";
import { ScreenshotHost } from "@/components/shared/shell/screenshot.host.shell";
import { TooltipPacer } from "@/components/shared/tooltip.pacer.component";

const getTabPrefetch = createMatch<TabId>().exhaustive({
  anilist: () => import("@/routes/anilist.route"),
  collection: () => import("@/routes/collection.route"),
  news: () => import("@/routes/news.route"),
  player: () => import("@/routes/player.route"),
  search: () => import("@/routes/search.route"),
  settings: () => import("@/routes/settings.route"),
  stream: () => import("@/routes/stream.route"),
  manga: () => import("@/routes/manga.route"),
  torrent: () => import("@/routes/torrent.route"),
});

const TAB_WARM: Partial<Record<TabId, (client: QueryClient) => Promise<unknown>>> = {
  stream: (client) => prefetchStreamConsts(client),
};

const handlePatchSettings: () => void = () => patchSettings({ fastLaunch: true });
const handleReload: () => void = () => window.location.reload();
const handlePreventDefault: (e: ReactMouseEvent<HTMLElement, MouseEvent>) => void = (e) =>
  e.preventDefault();

function App() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { tabs, update, updatePromptOpen, closeUpdatePrompt } = useApp();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const activeTab = tabIdFromPath(pathname) ?? "search";

  const queryClient = useQueryClient();
  const customTitleBarEnabled = useCell(settingsAtoms.customTitleBarEnabled);
  const statusBarEnabled = useCell(settingsAtoms.statusBarEnabled);
  const fastLaunch = useCell(settingsAtoms.fastLaunch);
  const playerPrewarmEnabled = useCell(settingsAtoms.playerPrewarmEnabled);
  const currentTheme = useCell(themeAtoms.currentTheme);
  const prefetchedTabs = useRef<Set<TabId>>(new Set());

  const goToTab = (id: TabId) => {
    if (id === "settings") {
      const tab = getLastSettingsTab();
      navigate({ to: "/settings", search: { tab: tab ?? "general" } });

      return;
    }

    navigate({ to: tabPathFromId(id) });
  };

  const prefetchTab = (id: TabId) => {
    if (isCurrentSessionSafe()) return;

    if (prefetchedTabs.current.has(id)) return;

    if (tabs.some((tab) => tab.id === id && tab.disabled)) return;
    prefetchedTabs.current.add(id);
    (async () => {
      const [, error] = await attempt(getTabPrefetch(id)());

      if (error) {
        prefetchedTabs.current.delete(id);
        reportBackgroundError("tab.prefetch", error);

        return;
      }

      const warm = TAB_WARM[id];

      if (warm) {
        ignore(attempt(warm(queryClient)).then(() => undefined));
      }
    })();
  };

  useTray(tabs, goToTab);
  useVimMode();
  useDayNightScheduler();
  useEnsureAnimeIndex();
  useCoverModeSync();
  useDiscordPresence(activeTab);
  usePlayerPrewarm(activeTab, playerPrewarmEnabled);
  usePrewarmSpellIndex();

  const openDataFolder = (dir: string) => {
    if (!dir) return;
    (async () => {
      const [, error] = await attempt(openPath(dir));

      if (error) reportBackgroundError("database.open-folder", error);
    })();
  };

  const splash = useSplashStages(tabs.length > 0);
  usePrewarmHistory(splash.done);

  useEffect(() => {
    if (!fastLaunch && !splash.done && !splash.dbFailed) return;
    markStartup("home_interactive");
    reportStartup();
  }, [fastLaunch, splash.dbFailed, splash.done]);

  if (!fastLaunch && !splash.done && !splash.dbFailed) {
    return (
      <SplashScreen
        stages={splash.stages}
        themeName={currentTheme}
        safe={isCurrentSessionSafe()}
        fastLaunch={false}
        onToggleFastLaunch={handlePatchSettings}
      />
    );
  }

  if (splash.dbFailed) {
    return (
      <DbScreen
        error={splash.dbError ?? ""}
        themeName={currentTheme}
        safe={isCurrentSessionSafe()}
        dataDir={splash.dbStatus?.dataDir ?? ""}
        onRetry={() => splash.retryDatabase()}
        onReload={handleReload}
        onOpenFolder={() => openDataFolder(splash.dbStatus?.dataDir ?? "")}
      />
    );
  }

  return (
    <TooltipPacer>
      <main
        className="relative h-screen w-screen overflow-hidden"
        onContextMenu={handlePreventDefault}
      >
        <ShellOverlays
          update={update}
          updatePromptOpen={updatePromptOpen}
          closeUpdatePrompt={closeUpdatePrompt}
        />
        <TorrentRuntime />
        <ScreenshotHost />
        <KeyboardHintOverlay />
        <PageFindBar />
        <NotificationToasts />
        <section className="relative z-(--z-panel) flex h-full flex-col">
          <div className="ui-panel flex h-full flex-col">
            {customTitleBarEnabled && <TitleBar title="iluhaAnime" />}
            <div className="shrink-0">
              <div className="flex max-w-full shrink-0 items-center gap-1 pt-1 pr-2 pl-2">
                <Tabs
                  ariaLabel={t("common.sections")}
                  tabs={tabs}
                  activeTab={activeTab}
                  onChange={goToTab}
                  onPrefetch={prefetchTab}
                  onReorder={reorderMainTabs}
                />
                <NotificationTray />
              </div>
            </div>
            <OfflineBanner />
            <div className="windows95-border bg-surface relative mx-1 mb-1 min-h-0 flex-1 overflow-hidden">
              <Outlet />
            </div>
            {statusBarEnabled && (
              <div className="relative">
                <StatusBar tabLabel={tabs.find((tab) => tab.id === activeTab)?.label ?? ""} />
              </div>
            )}
          </div>
        </section>
      </main>
    </TooltipPacer>
  );
}

export default App;
