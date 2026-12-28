import { FileWarning, RefreshCw } from "lucide-react";
import { useCallback, useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { describeTorrIssue } from "@/lib/core/ui/problem.utils";

export function TorrentProblem({
  error,
  missing,
  onRecheck,
  onRecreate,
}: {
  error: string | null;
  missing: boolean;
  onRecheck: () => void;
  onRecreate: () => void;
}) {
  const { t } = useI18n();
  const [pendingRecreate, setPendingRecreate] = useState<boolean>(false);
  const problem = describeTorrIssue(error, missing);

  const handleClick = useCallback<() => void>(() => setPendingRecreate(true), [setPendingRecreate]);
  const handleConfirm = useCallback<() => void>(() => {
    onRecreate();
    setPendingRecreate(false);
  }, [onRecreate, setPendingRecreate]);
  const handleCancel = useCallback<() => void>(
    () => setPendingRecreate(false),
    [setPendingRecreate],
  );
  const handleClose = useCallback<() => void>(
    () => setPendingRecreate(false),
    [setPendingRecreate],
  );

  return (
    <div className="mt-1 flex items-start gap-1">
      <div className="flex min-w-0 flex-col">
        {missing && (
          <span className="windows95-font text-torrent-missing flex items-center gap-1 text-xs">
            <FileWarning className="size-3 shrink-0" />
            {t("torrent.problem.missing")}
          </span>
        )}
        {error !== null && error !== "" && (
          <span className="text-destructive windows95-font truncate text-xs" title={error}>
            {missing ? error : t(problem.headlineKey)}
          </span>
        )}
        {!missing && (error === null || error === "") && (
          <span className="text-destructive windows95-font truncate text-xs">
            {t(problem.headlineKey)}
          </span>
        )}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Button className="windows95-text text-xs" onClick={onRecheck}>
          {t("torrent.recheck")}
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="size-4"
          hint={t("torrent.recreate")}
          onClick={handleClick}
        >
          <RefreshCw className="size-3" />
        </Button>
      </div>
      {pendingRecreate && (
        <ConfirmDialog
          open
          title={t("torrent.recreate.title")}
          message={t("torrent.recreate.message")}
          confirmLabel={t("torrent.recreate.confirm")}
          variant="destructive"
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          onClose={handleClose}
        />
      )}
    </div>
  );
}
