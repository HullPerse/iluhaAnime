import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatPreparationTime, getPlayerDiagnostics } from "@/lib/player/diagnostics.utils";

function RuntimeDiagnostics() {
  const { t } = useI18n();
  const diagnostics = useQuery({
    queryKey: ["player", "diagnostics"],
    queryFn: getPlayerDiagnostics,
    refetchInterval: 2000,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const report = diagnostics.data;

  return (
    <>
      {report && (
        <>
          {[
            { label: t("player.media.diagnostics.decoder"), value: report.decoder },
            { label: t("player.media.diagnostics.vo"), value: report.videoOutput },
            { label: t("player.media.diagnostics.gpu"), value: report.gpuContext },
            { label: t("player.media.diagnostics.ao"), value: report.audioOutput },
          ].map((row) => (
            <div key={row.label} className="mb-0.5 flex justify-between gap-2">
              <span className="text-muted text-xs">{row.label}:</span>
              <span className="font-bold tabular-nums">{row.value ?? "-"}</span>
            </div>
          ))}
          <div className="windows95-text mt-2 mb-1 text-xs font-bold">
            {t("player.media.diagnostics.preparation")}
          </div>
          {[
            {
              label: t("player.media.diagnostics.windowReady"),
              value: report.startup.windowCreatedAtMs,
            },
            {
              label: t("player.media.diagnostics.nativeReady"),
              value: report.startup.nativeReadyAtMs,
            },
            {
              label: t("player.media.diagnostics.frontendReady"),
              value: report.startup.frontendReadyAtMs,
            },
          ].map((row) => (
            <div key={row.label} className="mb-0.5 flex justify-between gap-2">
              <span className="text-muted text-xs">{row.label}:</span>
              <span className="font-bold tabular-nums">{formatPreparationTime(row.value)}</span>
            </div>
          ))}
        </>
      )}
      {diagnostics.isError && (
        <div role="status" className="mt-1 text-xs">
          {t("player.media.diagnostics.error")}
          <Button
            loading={diagnostics.isFetching}
            onClick={() => {
              diagnostics.refetch().catch(() => undefined);
            }}
          >
            {t("player.media.diagnostics.retry")}
          </Button>
        </div>
      )}
    </>
  );
}

export default RuntimeDiagnostics;
