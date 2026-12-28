import { Ban, ListVideo } from "lucide-react";

import { HostStatsLine } from "@/components/shared/host.stats/line.host.stats";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import { useHostStats } from "@/hooks/host.stats.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { formatETA } from "@/lib/core/text/time.utils";
import type { UpscaleQueueItem } from "@/types/core/upscale";

const STAGE_BY_STATUS: Record<string, "initializing" | null> = { processing: "initializing" };

export function UpscaleProgressPanel({
  activeItem,
  onCancel,
}: {
  activeItem: UpscaleQueueItem | null;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const hostStats = useHostStats(activeItem?.status === "processing");

  if (!activeItem) return null;
  const hasFrameProgress =
    activeItem.current != null && activeItem.total != null && activeItem.total > 0;
  const stage = hasFrameProgress ? "encoding" : (STAGE_BY_STATUS[activeItem.status] ?? null);
  const etaSecs =
    activeItem.speed &&
    activeItem.speed > 0 &&
    activeItem.current != null &&
    activeItem.total != null
      ? (activeItem.total - activeItem.current) / activeItem.speed
      : null;

  return (
    <renderParts.part1
      activeItem={activeItem}
      t={t}
      stage={stage}
      etaSecs={etaSecs}
      hostStats={hostStats}
      onCancel={onCancel}
    />
  );
}

const renderParts = { part1: renderPart1 };

function renderPart1({
  activeItem,
  t,
  stage,
  etaSecs,
  hostStats,
  onCancel,
}: {
  activeItem: import("@/types/core/upscale").UpscaleQueueItem;
  t: ReturnType<typeof useI18n>["t"];
  stage: "encoding" | "initializing" | null;
  etaSecs: number | null;
  hostStats: import("@/types/core/ipc").HostStats | null;
  onCancel: () => void;
}) {
  return (
    <div className="flex min-w-xl flex-col gap-2 p-1">
      {activeItem.status === "queued" && (
        <div className="flex flex-col items-center gap-2 py-4">
          <ListVideo className="text-hint size-5" />
          <span className="windows95-text text-xs">{t("player.upscale.queued")}</span>
        </div>
      )}

      {activeItem.status === "processing" && stage === "initializing" && (
        <div className="flex flex-col items-center gap-2 py-4">
          <SmallLoader size={5} />
          <span className="windows95-text text-xs">{t("player.upscale.initializing")}</span>
        </div>
      )}

      {stage === "encoding" && (
        <>
          <ProgressBar value={activeItem.current ?? 0} max={activeItem.total ?? 1} />
          <span className="windows95-text text-center text-xs">{activeItem.progress ?? 0}%</span>
          {etaSecs != null && (
            <span className="windows95-text text-hint text-center text-xs">
              {t("player.upscale.eta", { time: formatETA(etaSecs, t, "minute") })}
            </span>
          )}
        </>
      )}
      <HostStatsLine
        stats={activeItem.status === "processing" ? hostStats : null}
        className="windows95-text text-hint text-center text-xs"
      />

      <div className="mt-1 flex flex-row justify-center gap-1">
        <Button variant="destructive" onClick={onCancel}>
          <Ban className="size-3" />
          {t("player.upscale.cancel")}
        </Button>
      </div>
    </div>
  );
}
