import { useI18n } from "@/hooks/i18n.hook";
import { probeStatus } from "@/lib/core/diagnostics/analyze.utils";
import type { DiagnosticRunResult } from "@/types/core/diagnostics";
import {
  getDiagnosticStatusClass,
  getDiagnosticStatusKey,
} from "@/config/diagnostics/display.config";

export function ResultCell({ result }: { result: DiagnosticRunResult | undefined }) {
  const { t } = useI18n();

  if (!result) return <span className="text-hint">-</span>;
  const status = probeStatus(result);
  const latency = result.diagnosis?.https.latencyMs;
  const label = t(getDiagnosticStatusKey(status));

  return (
    <span className={getDiagnosticStatusClass(status)} title={result.error ?? undefined}>
      {latency === undefined
        ? label
        : t("settings.diagnostics.status.latency", { status: label, latency })}
    </span>
  );
}
