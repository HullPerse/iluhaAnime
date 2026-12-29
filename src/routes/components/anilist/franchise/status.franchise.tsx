import { Network } from "lucide-react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { isError as isErrorInstance } from "@hullperse/hp_utils/is";
import type { FranchiseStatusProps } from "@/types/anilist/franchise/status";

const LOADING_HEIGHT = 300;

function FranchiseStatus({ isLoading, isError, error, hasData, onRetry }: FranchiseStatusProps) {
  const { t } = useI18n();

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 p-4 text-sm">
        <span className="text-destructive windows95-text">
          {t("anilist.franchise.load.error", {
            error: isErrorInstance(error) ? error.message : t("anilist.franchise.unknown.error"),
          })}
        </span>
        <Button onClick={onRetry} className="cursor-pointer px-2 py-1 text-xs" variant="default">
          {t("anilist.franchise.retry")}
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center" style={{ height: LOADING_HEIGHT }}>
        <SmallLoader />
      </div>
    );
  }

  if (!hasData) {
    return <EmptyState icon={Network} title={t("anilist.franchise.empty")} className="h-20 p-2" />;
  }

  return null;
}

export default FranchiseStatus;
