import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";

import { AnimatedNumber } from "@/components/shared/animated.number.component";
import ProgressBar from "@/components/shared/progress.component";
import { useI18n } from "@/hooks/i18n.hook";
import { createInterval } from "@hullperse/hp_utils/interval";
import { useCell } from "@hullperse/hp_utils/react";
import {
  DISPLAY_BAR_CLASS,
  displayStateLabel,
  formatSpeed,
  getDisplayState,
} from "@/lib/torrent/torrent.common.utils";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { formatElapsed, formatETA } from "@/lib/core/text/time.utils";
import { torrentAtoms } from "@/store/download.store";
import type { TorrentInfo } from "@/types/torrent/torrent";

const handleFormatBytes: (v: number) => string = (v) => formatBytes(v);
const handleformat: (v: number) => string = (v) => formatBytes(v);

export function TorrentProgress({ item }: { item: TorrentInfo }) {
  const { t } = useI18n();
  const lastActiveAt = useCell(torrentAtoms.lastActiveAt);
  const display = getDisplayState(item, lastActiveAt, Date.now());
  const progress = item.progress * 100;
  const initializing = display === "initializing";
  const sinceSecs = lastActiveAt[item.id];
  const [, setNowTick] = useState<number>(0);
  useEffect(() => {
    if (!initializing) return;
    const { cancel } = createInterval(() => setNowTick((x) => x + 1), 1000);

    return cancel;
  }, [initializing]);
  const initElapsedSecs =
    initializing && sinceSecs !== undefined && sinceSecs > 0
      ? Math.max(0, Math.floor(Date.now() / 1000) - sinceSecs)
      : null;

  return (
    <renderParts.part1
      item={item}
      display={display}
      initializing={initializing}
      t={t}
      initElapsedSecs={initElapsedSecs}
      progress={progress}
    />
  );
}

const renderParts = { part1: renderPart1 };

function renderPart1({
  item,
  display,
  initializing,
  t,
  initElapsedSecs,
  progress,
}: {
  item: import("@/types/torrent/torrent").TorrentInfo;
  display: import("@/types/torrent/torrent").TorrentDisplayState;
  initializing: boolean;
  t: ReturnType<typeof useI18n>["t"];
  initElapsedSecs: number | null;
  progress: number;
}) {
  return (
    <section className="flex w-full flex-row items-start justify-between gap-1">
      <div className="flex w-full flex-col">
        <ProgressBar
          value={item.progress_bytes}
          max={item.total_bytes}
          className="h-3"
          barClassName={DISPLAY_BAR_CLASS[display]}
          indeterminate={initializing}
        />
        <div className="flex items-center gap-1">
          <span className="windows95-text text-hint">
            {displayStateLabel(display, t)}
            {initElapsedSecs !== null && ` - ${formatElapsed(initElapsedSecs, t)}`}
          </span>
          <span className="windows95-font text-xs">
            {item.total_bytes > 0 ? (
              <>
                <AnimatedNumber value={item.progress_bytes} format={handleFormatBytes} />
                {" / "}
                <AnimatedNumber value={item.total_bytes} format={handleformat} /> (
                <AnimatedNumber value={progress} format={(v) => `${v.toFixed(1)}%`} />)
              </>
            ) : (
              <AnimatedNumber value={item.progress_bytes} format={(v) => formatBytes(v)} />
            )}
          </span>
          <span className="windows95-font text-hint text-xs">
            {formatSpeed(item.download_speed)}
            {item.share_ratio > 0 && (
              <span className="ml-1">
                {t("torrent.ratio", { ratio: item.share_ratio.toFixed(2) })}
              </span>
            )}
            {item.download_speed > 0 && formatETA(item.eta_secs, t) && " - "}
            {formatETA(item.eta_secs, t)}
          </span>
          <span className="ml-auto flex flex-row">
            {(item.upload_speed > 0 || item.uploaded_bytes > 0 || item.peers_connected > 0) && (
              <div className="flex items-center gap-1">
                {item.upload_speed > 0 && (
                  <span className="text-hint windows95-font text-xs">
                    <ArrowUp className="inline size-2.5" /> {formatSpeed(item.upload_speed)}
                  </span>
                )}
                {item.uploaded_bytes > 0 && (
                  <span className="text-hint windows95-font text-xs">
                    <ArrowUp className="inline size-2.5" /> {formatBytes(item.uploaded_bytes)}
                  </span>
                )}
                <span className="text-hint windows95-font text-xs">
                  {t("torrent.peers", { count: item.peers_connected })}
                </span>
              </div>
            )}
          </span>
        </div>
        {display === "checking" && item.checking_file && (
          <span
            className="windows95-text text-hint min-w-0 truncate text-xs"
            title={item.checking_file}
          >
            {t("torrent.checking.file", { name: item.checking_file })}
          </span>
        )}
      </div>
    </section>
  );
}
