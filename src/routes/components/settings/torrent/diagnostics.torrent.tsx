import { useCallback, useState } from "react";

import { systemApi } from "@/api/system.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useOnlineStatus } from "@/hooks/network.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { createDispatch, createMatch, DEFAULT } from "@hullperse/hp_utils/match";
import { useCell } from "@hullperse/hp_utils/react";
import { StageRow } from "@/routes/components/settings/torrent/stage.row.torrent";
import { settingsAtoms } from "@/store/settings.store";
import type { NetworkDiagnosis, NetworkVerdict } from "@/types/api/network";
import type { TFunc } from "@/types/core/i18n";

const RUTRACKER_DIAG_URL = "https://rutracker.org/forum/index.php";

const verdictLabel = createDispatch<[t: TFunc], string, NetworkVerdict>()
  .cases({
    ok: (t) => t("settings.torrent.diagnostics.verdict.ok"),
    dns_failed: (t) => t("settings.torrent.diagnostics.verdict.dns"),
    tcp_failed: (t) => t("settings.torrent.diagnostics.verdict.tcp"),
    tls_failed: (t) => t("settings.torrent.diagnostics.verdict.tls"),
    http_status: (t) => t("settings.torrent.diagnostics.verdict.http"),
    anti_bot: (t) => t("settings.torrent.diagnostics.verdict.antibot"),
    proxy_failed: (t) => t("settings.torrent.diagnostics.verdict.proxy"),
    request_failed: (t) => t("settings.torrent.diagnostics.verdict.request"),
  })
  .exhaustive();

const verdictDetail = createDispatch<[report: NetworkDiagnosis, t: TFunc], string, NetworkVerdict>()
  .cases({
    ok: (_report, t) => t("settings.torrent.diagnostics.verdict.ok.detail"),
    http_status: (report, t) =>
      t("settings.torrent.diagnostics.verdict.http.detail", {
        status: report.https.status ?? "-",
      }),
    anti_bot: (_report, t) => t("settings.torrent.diagnostics.verdict.antibot.detail"),
    dns_failed: (report, t) => report.dnsError ?? t("settings.torrent.diagnostics.none"),
    tcp_failed: (report, t) =>
      report.tcp.find((probe) => !probe.ok)?.error ?? t("settings.torrent.diagnostics.none"),
    tls_failed: (report, t) => report.https.error ?? t("settings.torrent.diagnostics.none"),
    proxy_failed: (report, t) =>
      report.proxyRoute?.error ?? report.https.error ?? t("settings.torrent.diagnostics.none"),
    request_failed: (report, t) => report.https.error ?? t("settings.torrent.diagnostics.none"),
  })
  .exhaustive();

const stageMessageKey = createMatch({
  dns: "settings.torrent.diagnostics.stage.dns",
  tcp: "settings.torrent.diagnostics.stage.tcp",
  tls: "settings.torrent.diagnostics.stage.tls",
  client: "settings.torrent.diagnostics.stage.client",
  [DEFAULT]: "settings.torrent.diagnostics.stage.request",
});

function stageLabel(stage: string | null, t: TFunc): string {
  return t(stageMessageKey(stage ?? ""));
}

export function TorrDiagOpts() {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const proxyUrl = useCell(settingsAtoms.searchProxyUrls).rutracker?.trim() ?? "";
  const [report, setReport] = useState<NetworkDiagnosis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const run = useCallback<() => Promise<void>>(async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    await (async () => {
      const [result, failure] = await attempt(
        systemApi.diagnoseNetwork(RUTRACKER_DIAG_URL, proxyUrl || null),
      );

      if (failure) {
        setReport(null);
        setError(failure.message);

        return;
      }

      setReport(result);
    })().finally(() => {
      setLoading(false);
    });
  }, [loading, setLoading, setError, proxyUrl, setReport]);

  const actionLabel =
    report === null
      ? t("settings.torrent.diagnostics.action")
      : t("settings.torrent.diagnostics.retry");

  const handleCatch = useCallback<() => void>(() => {
    run().catch(() => undefined);
  }, [run]);

  return (
    <section className="ui-panel" data-find-section="torrent.diagnostics">
      <renderParts.part3 t={t} />
      <renderParts.part4
        loading={loading}
        isOnline={isOnline}
        actionLabel={actionLabel}
        t={t}
        handleCatch={handleCatch}
        proxyUrl={proxyUrl}
        error={error}
        report={report}
      />
    </section>
  );
}

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
  loading,
  isOnline,
  actionLabel,
  t,
  handleCatch,
  proxyUrl,
  error,
}: {
  loading: boolean;
  isOnline: boolean;
  actionLabel: string;
  t: ReturnType<typeof useI18n>["t"];
  handleCatch: () => void;
  proxyUrl: string;
  error: string | null;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="h-6 px-2 text-xs"
          loading={loading}
          disabled={!isOnline}
          onClick={handleCatch}
        >
          {actionLabel}
        </Button>
        {!isOnline && (
          <span className="text-hint windows95-text text-xs">{t("tabs.offlineUnavailable")}</span>
        )}
        <span className="text-hint windows95-text text-xs">
          {proxyUrl
            ? t("settings.torrent.diagnostics.via.proxy")
            : t("settings.torrent.diagnostics.via.direct")}
        </span>
      </div>

      {error !== null && (
        <span className="text-destructive windows95-text text-xs" role="alert">
          {t("settings.torrent.diagnostics.failed")}: {error}
        </span>
      )}
    </>
  );
}

function renderPart2({
  report,
  t,
}: {
  report: NetworkDiagnosis | null;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    report !== null && (
      <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
        <div className="flex flex-col gap-0.5">
          <span
            className={`windows95-text text-xs font-bold ${
              report.verdict === "ok" ? "text-success" : "text-destructive"
            }`}
          >
            {verdictLabel(report.verdict, t)}
          </span>
          <span className="windows95-text text-hint text-xs wrap-break-word">
            {verdictDetail(report.verdict, report, t)}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <StageRow label={t("settings.torrent.diagnostics.stage.dns")}>
            {report.dnsError !== null ? (
              <span className="text-destructive">{report.dnsError}</span>
            ) : report.dns.length === 0 ? (
              t("settings.torrent.diagnostics.none")
            ) : (
              report.dns.map((answer) => answer.address).join(", ")
            )}
          </StageRow>

          <StageRow label={t("settings.torrent.diagnostics.stage.tcp")}>
            {report.tcp.length === 0 ? (
              t("settings.torrent.diagnostics.none")
            ) : (
              <div className="flex flex-col gap-0.5">
                {report.tcp.map((probe) => (
                  <span key={probe.address} className={probe.ok ? undefined : "text-destructive"}>
                    {probe.address}:{" "}
                    {probe.ok
                      ? t("settings.torrent.diagnostics.tcp.ok", {
                          latency: probe.latencyMs,
                        })
                      : (probe.error ?? t("settings.torrent.diagnostics.unavailable"))}
                  </span>
                ))}
              </div>
            )}
          </StageRow>

          <StageRow label={t("settings.torrent.diagnostics.stage.https")}>
            {report.https.error !== null ? (
              <span className="text-destructive">
                {t("settings.torrent.diagnostics.https.fail", {
                  stage: stageLabel(report.https.errorStage, t),
                  error: report.https.error,
                })}
              </span>
            ) : (
              <div className="flex flex-col gap-0.5">
                <span>
                  {t("settings.torrent.diagnostics.https.summary", {
                    status: report.https.status ?? "-",
                    version: report.https.httpVersion ?? "-",
                    latency: report.https.latencyMs,
                  })}
                </span>
                {report.https.remoteAddress !== null && (
                  <span className="text-hint">
                    {t("settings.torrent.diagnostics.https.remote", {
                      address: report.https.remoteAddress,
                    })}
                  </span>
                )}
                {report.https.challenge && (
                  <span className="text-destructive">
                    {t("settings.torrent.diagnostics.challenge")}
                  </span>
                )}
              </div>
            )}
          </StageRow>

          <StageRow label={t("settings.torrent.diagnostics.stage.ipv6")}>
            {report.ipv6Reachable === null
              ? t("settings.torrent.diagnostics.none")
              : report.ipv6Reachable
                ? t("settings.torrent.diagnostics.available")
                : t("settings.torrent.diagnostics.unavailable")}
          </StageRow>

          <StageRow label={t("settings.torrent.diagnostics.stage.proxy")}>
            <div className="flex flex-col gap-0.5">
              <span>{report.proxy ?? t("settings.torrent.diagnostics.no.proxy")}</span>
              {report.proxyRoute !== null && (
                <span className={report.proxyRoute.ok ? undefined : "text-destructive"}>
                  {report.proxyRoute.ok
                    ? t("settings.torrent.diagnostics.proxy.route.ok", {
                        host: report.proxyRoute.host,
                        port: report.proxyRoute.port,
                        latency: report.proxyRoute.latencyMs,
                      })
                    : t("settings.torrent.diagnostics.proxy.route.fail", {
                        error:
                          report.proxyRoute.error ?? t("settings.torrent.diagnostics.unavailable"),
                      })}
                </span>
              )}
            </div>
          </StageRow>

          <StageRow label={t("settings.torrent.diagnostics.stage.torrent")}>
            <span className="text-hint">{t("settings.torrent.diagnostics.torrent.direct")}</span>
          </StageRow>
        </div>
      </div>
    )
  );
}

function renderPart3({ t }: { t: ReturnType<typeof useI18n>["t"] }) {
  return (
    <div className="ui-titlebar">
      <span className="text-title-text font-bold">{t("settings.torrent.diagnostics")}</span>
    </div>
  );
}

function renderPart4({
  loading,
  isOnline,
  actionLabel,
  t,
  handleCatch,
  proxyUrl,
  error,
  report,
}: {
  loading: boolean;
  isOnline: boolean;
  actionLabel: string;
  t: ReturnType<typeof useI18n>["t"];
  handleCatch: () => void;
  proxyUrl: string;
  error: string | null;
  report: NetworkDiagnosis | null;
}) {
  return (
    <div className="flex flex-col gap-1.5 p-2">
      <renderParts.part1
        loading={loading}
        isOnline={isOnline}
        actionLabel={actionLabel}
        t={t}
        handleCatch={handleCatch}
        proxyUrl={proxyUrl}
        error={error}
      />

      <renderParts.part2 report={report} t={t} />
    </div>
  );
}
