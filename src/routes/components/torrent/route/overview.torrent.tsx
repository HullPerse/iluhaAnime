import { AnimatedNumber } from "@/components/shared/animated.number.component";
import { HostStatsBars } from "@/components/shared/host.stats/bars.host.stats";
import { Button } from "@/components/ui/button.component";
import { LIFECYCLE_TABS } from "@/config/torrent/sort.config";
import { formatSpeed, getLifecycleLabel } from "@/lib/torrent/torrent.common.utils";
import type { TorrentRenderProps } from "@/types/ui/torrent/route";

import { SpeedGraph } from "@/routes/components/torrent/graph.torrent";
import SpeedLimitForm from "@/routes/components/torrent/speed.torrent";

export function TorrentOverview({ route, actions }: TorrentRenderProps) {
  return (
    <>
      <SpeedLimitForm
        limits={route.limits}
        downloadInput={route.downloadInput}
        uploadInput={route.uploadInput}
        onDownloadChange={route.setDownloadInput}
        onUploadChange={route.setUploadInput}
        onApply={actions.handleSpeedLimits}
      />
      <section
        className="windows95-active-border bg-primary flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1"
        role="status"
        aria-live="polite"
      >
        <span className="windows95-text text-xs">
          {route.t("torrent.summary.total", { count: route.torrents.length })}
        </span>
        <span className="windows95-text text-highlight text-xs">
          {route.t("torrent.summary.active", { count: route.summary.active })}
        </span>
        <span className="windows95-text text-success text-xs">
          {route.t("torrent.summary.seeding", { count: route.summary.seeding })}
        </span>
        <span className="windows95-text ml-auto text-xs">
          {route.t("torrent.summary.download.label")}{" "}
          <AnimatedNumber value={route.summary.download} format={formatSpeed} />
        </span>
        <span className="windows95-text text-xs">
          {route.t("torrent.summary.upload.label")}{" "}
          <AnimatedNumber value={route.summary.upload} format={formatSpeed} />
        </span>
        {typeof route.listenPort === "number" && route.listenPort > 0 && (
          <span className="windows95-text text-hint text-xs">
            {route.t("torrent.listen.port", { port: route.listenPort })}
          </span>
        )}
        <HostStatsBars stats={route.hostStats} />
      </section>
      <SpeedGraph
        download={route.summary.download}
        upload={route.summary.upload}
        peers={route.summary.peers}
        dht={route.dhtStats}
        active={route.torrents.length > 0}
      />
      <section className="windows95-active-border bg-primary flex flex-wrap items-center gap-1 p-0.5">
        {LIFECYCLE_TABS.map((lc) => (
          <Button
            key={lc}
            variant={route.lifecycleFilter === lc ? "outline" : "default"}
            size="default"
            className="px-1 py-0.5 text-xs"
            aria-pressed={route.lifecycleFilter === lc}
            onClick={() => route.setLifecycleFilter(lc)}
          >
            {lc === "all" ? route.t("torrent.all") : getLifecycleLabel(lc, route.t)}
          </Button>
        ))}
      </section>
    </>
  );
}
