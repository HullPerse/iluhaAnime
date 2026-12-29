import type { CacheStats, SummaryStorage } from "@/types/ui/summary.settings";
import { useQueryClient } from "@tanstack/react-query";
import { getVersion } from "@tauri-apps/api/app";
import { confirm, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Check, X } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { anilistApi } from "@/api/anilist.api";
import { clearMangaPageCache, getMangaPageStats } from "@/api/manga.api";
import { systemApi } from "@/api/system.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { resetCoverCache } from "@/hooks/cover.cache.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { resetRemoteImageCache } from "@/hooks/remote.image.hook";
import { useUpdateCheck } from "@/hooks/update.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import {
  attempt,
  attemptSequence,
  reportBackgroundError,
  withFallback,
} from "@hullperse/hp_utils/attempt";
import { cacheRate } from "@/lib/ui/summary.settings.utils";
import {
  showError,
  showInfo,
  showWarning,
  formatErrorDetail,
} from "@/lib/core/ui/notification.utils";
import { buildReproFrontend } from "@/lib/core/system/repro.utils";
import { searchAtoms } from "@/store/search.store";
import { getSettingsSnapshot } from "@/store/settings.store";
import type { SettingsTab } from "@/types/ui/settings";
import SummaryInfo from "@/routes/components/settings/summary/info.summary";
import SummaryCache from "@/routes/components/settings/summary/cache.summary";

const STORAGE_QUERY_KEY = queryKeys.summaryStorage();

export function SettingsSummary({ onJump }: { onJump: (tab: SettingsTab) => void }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const historyCount = useCell(searchAtoms.history).length;
  const queryStatCount = Object.keys(useCell(searchAtoms.queryStats)).length;
  const indexCount = useCell(searchAtoms.animeIndex).length;
  const { data: update, isFetching: checkingUpdate, check } = useUpdateCheck();

  const ffmpeg = useAppQuery("static", {
    queryKey: queryKeys.summaryFfprobe(),
    queryFn: () => withFallback(systemApi.checkFfprobe(), false),
  });
  const version = useAppQuery("static", {
    queryKey: queryKeys.summaryVersion(),
    queryFn: () => withFallback(getVersion(), "?"),
  });
  const storage = useAppQuery("slow", {
    queryKey: queryKeys.summaryStorage(),
    queryFn: async (): Promise<SummaryStorage> => {
      const images = (await withFallback(systemApi.getRemoteImagesStats(), {
        bytes: 0,
        count: 0,
      })) ?? { bytes: 0, count: 0 };
      const [anilistCache, mangaCache, videoCache] = await Promise.all([
        withFallback(anilistApi.getCacheStats(), { hits: 0, misses: 0 }),
        withFallback(getMangaPageStats(), { bytes: 0, count: 0 }),
        withFallback(systemApi.getVideoCacheStats(), { hits: 0, misses: 0 }),
      ]);

      return { anilistCache, images, mangaCache, videoCache };
    },
    staleTime: 30_000,
  });
  const cacheValue = (stats: CacheStats): string =>
    t("settings.summary.cacheValue", {
      hits: stats.hits,
      rate: cacheRate(stats),
      total: stats.hits + stats.misses,
    });
  const data = storage.data;
  const [collecting, setCollecting] = useState<boolean>(false);

  const clearImages = async () => {
    const ok = await confirm(t("settings.summary.images.confirm"));

    if (!ok) return;
    const error = await attemptSequence([
      () => systemApi.clearRemoteImageCache(),
      () => {
        resetCoverCache();
        resetRemoteImageCache();
      },
      () => queryClient.invalidateQueries({ queryKey: STORAGE_QUERY_KEY }),
    ]);

    if (error !== null) reportBackgroundError("summary.images.clear", error);
  };

  const handleClearImages = () => {
    clearImages().catch((error) => reportBackgroundError("summary.images.clear", error));
  };

  const clearMangaCache = async () => {
    const ok = await confirm(t("settings.summary.mangaCache.confirm"));

    if (!ok) return;
    const error = await attemptSequence([
      () => clearMangaPageCache(),
      () => queryClient.invalidateQueries({ queryKey: STORAGE_QUERY_KEY }),
    ]);

    if (error !== null) reportBackgroundError("summary.manga-cache.clear", error);
  };

  const handleClearMangaCache = () => {
    clearMangaCache().catch((error) => reportBackgroundError("summary.manga-cache.clear", error));
  };

  const refreshSummary = () => {
    queryClient.invalidateQueries({ queryKey: STORAGE_QUERY_KEY });
    queryClient.invalidateQueries({ queryKey: queryKeys.summaryFfprobe() });
  };

  const handleCheck = () => {
    runUpdateCheck(check, t).catch((error) => reportBackgroundError("summary.update.check", error));
  };

  const collectRepro = async () => {
    const [target, dialogError] = await attempt(
      saveDialog({
        defaultPath: "iluha-repro.zip",
        filters: [{ extensions: ["zip"], name: "Zip" }],
      }),
    );

    if (dialogError !== null || !target) return;
    setCollecting(true);
    const [, collectError] = await attempt(
      (async () => {
        const [version] = await attempt(getVersion());
        const frontend = buildReproFrontend({
          counts: { animeIndex: indexCount, history: historyCount, queryStats: queryStatCount },
          settings: getSettingsSnapshot(),
          version: version ?? "?",
        });

        return systemApi.collectReproBundle(frontend, target);
      })(),
    );
    setCollecting(false);

    if (collectError !== null) {
      showError(t("settings.summary.repro.error"), formatErrorDetail(collectError));
    }
  };

  const handleCollectRepro = () => {
    collectRepro().catch((error) => reportBackgroundError("summary.repro.collect", error));
  };

  const updateActionLabel = update ? t("updater.update") : t("updater.check");
  const updateActionTitle = update
    ? t("updater.check.available", { version: update.version })
    : t("updater.check");
  const ffmpegValue = renderFfmpegValue(t, ffmpeg.data);

  const handleJump = useCallback<() => void>(() => onJump("changelog"), [onJump]);

  return (
    <div className="ui-panel flex w-72 shrink-0 scrollbar-gutter-stable flex-col gap-2 overflow-y-auto p-2">
      <SummaryInfo
        t={t}
        storage={storage}
        ffmpeg={ffmpeg}
        refreshSummary={refreshSummary}
        version={version}
        updateActionLabel={updateActionLabel}
        updateActionTitle={updateActionTitle}
        handleCheck={handleCheck}
        checkingUpdate={checkingUpdate}
        isOnline={isOnline}
        ffmpegValue={ffmpegValue}
      />

      <SummaryCache
        t={t}
        data={data}
        handleClearImages={handleClearImages}
        handleClearMangaCache={handleClearMangaCache}
        cacheValue={cacheValue}
        handleCollectRepro={handleCollectRepro}
        collecting={collecting}
        handleJump={handleJump}
      />
    </div>
  );
}

function renderFfmpegValue(
  t: ReturnType<typeof useI18n>["t"],
  installed: boolean | undefined,
): ReactNode {
  if (installed === undefined) return "...";

  return installed ? (
    <span className="inline-flex items-center gap-1">
      <Check className="text-success size-3" aria-hidden />
      {t("settings.summary.ffmpeg.installed")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1">
      <X className="text-destructive size-3" aria-hidden />
      {t("settings.summary.ffmpeg.missing")}
    </span>
  );
}

async function runUpdateCheck(
  check: ReturnType<typeof useUpdateCheck>["check"],
  t: ReturnType<typeof useI18n>["t"],
): Promise<void> {
  const outcome = await check();

  if (outcome.status === "none") {
    showInfo(t("updater.title"), t("updater.check.none"));

    return;
  }

  if (outcome.status === "offline") {
    showWarning(t("network.offline.title"), t("network.action.unavailable"));

    return;
  }

  if (outcome.status === "error") {
    showError(t("updater.check.error"), formatErrorDetail(outcome.error));
  }
}
