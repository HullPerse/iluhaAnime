import { useI18n } from "@/hooks/i18n.hook";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { formatSpeed } from "@/lib/torrent/torrent.common.utils";
import type { HostStats } from "@/types/core/ipc";

export function HostStatsLine({
  stats,
  showNet = false,
  className = "windows95-text text-hint text-xs",
}: {
  stats: HostStats | null;
  showNet?: boolean;
  className?: string;
}) {
  const { t } = useI18n();

  if (!stats) return null;

  return (
    <span className={className}>
      {t("torrent.host.stats", {
        cpu: Math.round(stats.cpuUsage),
        used: formatBytes(stats.memoryUsed),
        total: formatBytes(stats.memoryTotal),
      })}
      {showNet &&
        t("torrent.host.stats.net", {
          rx: formatSpeed(stats.netRxBps),
          tx: formatSpeed(stats.netTxBps),
        })}
    </span>
  );
}
