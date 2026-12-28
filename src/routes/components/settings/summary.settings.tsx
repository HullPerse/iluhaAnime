import type { CacheStats, SummaryStorage } from "@/types/ui/summary.settings";
import { useQueryClient } from "@tanstack/react-query";
import { getVersion } from "@tauri-apps/api/app";
import { confirm, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Download, Check, RefreshCw, ScrollText, X } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";

import { AnimatedNumber } from "@/components/shared/animated.number.component";
import { anilistApi } from "@/api/anilist.api";
import { clearMangaPageCache, getMangaPageStats } from "@/api/manga.api";
import { systemApi } from "@/api/system.api";
import { Button } from "@/components/ui/button.component";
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
import { formatBytes } from "@hullperse/hp_utils/bytes";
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

import { SummaryButton } from "@/routes/components/settings/summary/button.settings";
import { SummaryRow } from "@/routes/components/settings/summary/row.settings";
import { SummarySection } from "@/routes/components/settings/summary/section.settings";

const STORAGE_QUERY_KEY = queryKeys.summaryStorage();

const summaryButtonIcon = <Download className="size-3" aria-hidden />;
const iconValue = <ScrollText className="size-3" aria-hidden />;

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

  const runUpdateCheck = async () => {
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
  };

  const handleCheck = () => {
    runUpdateCheck().catch((error) => reportBackgroundError("summary.update.check", error));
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
  let ffmpegValue: ReactNode = "...";

  if (ffmpeg.data !== undefined) {
    ffmpegValue = ffmpeg.data ? (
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

  const handleJump = useCallback<() => void>(() => onJump("changelog"), [onJump]);

  return (
    <div className="ui-panel flex w-72 shrink-0 scrollbar-gutter-stable flex-col gap-2 overflow-y-auto p-2">
      <renderParts.part1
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

      <renderParts.part2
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

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  storage,
  ffmpeg,
  refreshSummary,
  version,
  updateActionLabel,
  updateActionTitle,
  handleCheck,
  checkingUpdate,
  isOnline,
  ffmpegValue,
}: {
  t: ReturnType<typeof useI18n>["t"];
  storage: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/ui/summary.settings").SummaryStorage,
    Error
  >;
  ffmpeg: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    boolean,
    Error
  >;
  refreshSummary: () => void;
  version: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    string,
    Error
  >;
  updateActionLabel: string;
  updateActionTitle: string;
  handleCheck: () => void;
  checkingUpdate: boolean;
  isOnline: boolean;
  ffmpegValue: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-row items-center gap-1">
        <span className="windows95-text flex-1 text-xs font-bold">
          {t("settings.summary.title")}
        </span>
        <Button
          size="icon"
          className="size-5 shrink-0"
          hint={t("settings.summary.refresh")}
          loading={storage.isFetching || ffmpeg.isFetching}
          onClick={refreshSummary}
        >
          <RefreshCw className="size-3" />
        </Button>
      </div>

      <SummarySection title={t("settings.summary.app")}>
        <SummaryRow
          label={t("settings.summary.app.version")}
          value={version.data ?? "..."}
          busy={version.data === undefined}
          actionLabel={updateActionLabel}
          actionTitle={updateActionTitle}
          onAction={handleCheck}
          actionLoading={checkingUpdate}
          actionDisabled={!isOnline}
        />
        <SummaryRow
          label={t("settings.summary.ffmpeg")}
          value={ffmpegValue}
          busy={ffmpeg.data === undefined}
        />
      </SummarySection>
    </>
  );
}

function renderPart2({
  t,
  data,
  handleClearImages,
  handleClearMangaCache,
  cacheValue,
  handleCollectRepro,
  collecting,
  handleJump,
}: {
  t: ReturnType<typeof useI18n>["t"];
  data: import("@/types/ui/summary.settings").SummaryStorage | undefined;
  handleClearImages: () => void;
  handleClearMangaCache: () => void;
  cacheValue: (stats: import("@/types/ui/summary.settings").CacheStats) => string;
  handleCollectRepro: () => void;
  collecting: boolean;
  handleJump: () => void;
}) {
  return (
    <>
      <SummarySection title={t("settings.summary.storage")}>
        <SummaryRow
          label={t("settings.summary.images")}
          value={
            data === undefined ? (
              "..."
            ) : (
              <>
                <AnimatedNumber value={data.images.count} format={String} /> -{" "}
                {formatBytes(data.images.bytes)}
              </>
            )
          }
          busy={data === undefined}
          actionLabel={t("settings.summary.images.clear")}
          onAction={handleClearImages}
        />
        <SummaryRow
          label={t("settings.summary.mangaCache")}
          value={
            data === undefined ? (
              "..."
            ) : (
              <>
                <AnimatedNumber value={data.mangaCache.count} format={String} /> -{" "}
                {formatBytes(data.mangaCache.bytes)}
              </>
            )
          }
          busy={data === undefined}
          actionLabel={t("settings.summary.mangaCache.clear")}
          onAction={handleClearMangaCache}
        />
        <SummaryRow
          label={t("settings.summary.anilistCache")}
          value={data === undefined ? "..." : cacheValue(data.anilistCache)}
          busy={data === undefined}
        />
        <SummaryRow
          label={t("settings.summary.videoCache")}
          value={data === undefined ? "..." : cacheValue(data.videoCache)}
          busy={data === undefined}
        />
      </SummarySection>

      <SummarySection title={t("settings.summary.help")}>
        <SummaryButton
          label={t("settings.summary.repro")}
          title={t("settings.summary.repro.hint")}
          icon={summaryButtonIcon}
          onClick={handleCollectRepro}
          busy={collecting}
        />
        <SummaryButton label={t("settings.changelog")} icon={iconValue} onClick={handleJump} />
      </SummarySection>
    </>
  );
}
