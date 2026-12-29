import type { UseQueryResult } from "@tanstack/react-query";
import type { SummaryStorage } from "@/types/ui/summary.settings";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { SummaryRow } from "@/routes/components/settings/summary/row.settings";
import { SummarySection } from "@/routes/components/settings/summary/section.settings";

function SummaryInfo({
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
  storage: UseQueryResult<SummaryStorage, Error>;
  ffmpeg: UseQueryResult<boolean, Error>;
  refreshSummary: () => void;
  version: UseQueryResult<string, Error>;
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

export default SummaryInfo;
