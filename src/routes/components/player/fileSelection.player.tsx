import { ConfirmDialog } from "@/components/shared/confirm.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { usePlayerFileSelection } from "@/hooks/player/fileSelection.hook";

/** Shows the file selection actions and the Recycle Bin confirmation. */
export default function FileSelection({
  selection,
}: {
  selection: ReturnType<typeof usePlayerFileSelection>;
}) {
  const { t } = useI18n();
  const first = selection.confirm?.[0];

  return (
    <>
      {(selection.count > 0 || selection.busy) && (
        <div className="windows95-active-border bg-primary flex items-center gap-1 p-0.5">
          <span role="status" className="windows95-text mr-auto px-1 text-xs">
            {selection.busy
              ? t("player.files.recycle.running")
              : t("torrent.bulk.selected", { count: selection.count })}
          </span>
          <Button variant="error" disabled={selection.busy} onClick={selection.handleRequest}>
            {t("player.files.delete.selected")}
          </Button>
          <Button disabled={selection.busy} onClick={selection.handleClear}>
            {t("torrent.bulk.clear")}
          </Button>
        </div>
      )}
      {first && (
        <ConfirmDialog
          open
          title={t("player.files.recycle.title")}
          message={
            selection.confirm?.length === 1
              ? t("player.files.recycle.one", { name: first.name })
              : t("player.files.recycle.many", { count: selection.confirm?.length ?? 0 })
          }
          confirmLabel={t("common.delete")}
          variant="destructive"
          onCancel={selection.handleCancel}
          onConfirm={selection.handleSubmit}
        />
      )}
    </>
  );
}
