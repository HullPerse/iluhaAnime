import type { DiagnosticFinding, DiagnosticRunResult } from "@/types/core/diagnostics";

export interface GroupedProbe {
  direct?: DiagnosticRunResult;
  proxy?: DiagnosticRunResult;
}

export type FindingBase = Pick<
  DiagnosticFinding,
  | "group"
  | "probeId"
  | "probeLabelKey"
  | "directStatus"
  | "proxyStatus"
  | "directLatencyMs"
  | "proxyLatencyMs"
>;

export interface ProbeVerdict {
  findings: DiagnosticFinding[];
  ok: boolean;
  skipped: boolean;
}
