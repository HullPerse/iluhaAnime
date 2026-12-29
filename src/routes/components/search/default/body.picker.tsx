import { ShieldAlert } from "lucide-react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { Input } from "@/components/ui/input.component";
import type { useI18n } from "@/hooks/i18n.hook";
import { formatElapsed } from "@/lib/core/text/time.utils";
import type { PickerSafetyReport } from "@/types/torrent/picker";
import type { FileOrder, PickerTorrent } from "@/types/torrent/torrent";

import PickerFiles from "@/routes/components/search/default/files.picker";

function PickerBody({
  loading,
  elapsed,
  t,
  onCancel,
  allSelected,
  handleToggleAll,
  selected,
  torrent,
  safety,
  selectedSize,
  totalSize,
  fileOrder,
  toggleFolder,
  conflictingFiles,
  toggleFile,
  parseTitlesSearch,
  saveDir,
  handleBrowseFolder,
  browsing,
  sequential,
  handleSetSequential,
  handleConfirm,
  downloadBlocked,
  isLoading,
}: {
  loading: boolean;
  elapsed: number;
  t: ReturnType<typeof useI18n>["t"];
  onCancel: () => void;
  allSelected: boolean;
  handleToggleAll: () => void;
  selected: Set<number>;
  torrent: PickerTorrent | null;
  safety: PickerSafetyReport;
  selectedSize: number;
  totalSize: number;
  fileOrder: FileOrder;
  toggleFolder: (indices: number[]) => void;
  conflictingFiles: Set<string>;
  toggleFile: (index: number) => void;
  parseTitlesSearch: boolean;
  saveDir: string;
  handleBrowseFolder: () => Promise<void>;
  browsing: boolean;
  sequential: boolean;
  handleSetSequential: (v: boolean) => void;
  handleConfirm: () => Promise<void>;
  downloadBlocked: boolean;
  isLoading: boolean;
}) {
  return loading ? (
    <section className="flex flex-col items-center justify-center gap-2 py-4">
      <SmallLoader />
      <span className="windows95-text text-hint">{formatElapsed(elapsed, t)}</span>
      <Button onClick={onCancel}>{t("common.cancel")}</Button>
    </section>
  ) : (
    <section className="flex h-full w-full flex-1 flex-col items-center gap-2 py-4">
      {safety.flagged.length > 0 && (
        <div
          className="windows95-border bg-surface flex w-full items-start gap-2 px-2 py-1"
          role="alert"
        >
          <ShieldAlert className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="windows95-text text-destructive text-xs font-bold">
              {t("picker.safety.title")}
            </span>
            <span className="windows95-text text-xs">
              {t("picker.safety.warning", { count: safety.flagged.length })}
            </span>
            {safety.dangerIndices.length > 0 && (
              <span className="windows95-text text-destructive text-xs">
                {t("picker.safety.danger", { count: safety.dangerIndices.length })}
              </span>
            )}
          </div>
        </div>
      )}
      <PickerFiles
        t={t}
        allSelected={allSelected}
        handleToggleAll={handleToggleAll}
        selected={selected}
        torrent={torrent}
        safety={safety}
        selectedSize={selectedSize}
        totalSize={totalSize}
        fileOrder={fileOrder}
        toggleFolder={toggleFolder}
        conflictingFiles={conflictingFiles}
        toggleFile={toggleFile}
        parseTitlesSearch={parseTitlesSearch}
      />

      <div className="flex w-full items-center gap-1">
        <span className="windows95-text shrink-0">{t("picker.folder")}</span>
        <Input className="flex-1" aria-label={t("picker.folder")} value={saveDir} readOnly />
        <Button onClick={handleBrowseFolder} disabled={browsing || loading}>
          {t("picker.browse")}
        </Button>
      </div>

      <div className="flex w-full items-center justify-between">
        <label className="windows95-text flex cursor-pointer items-center gap-1 select-none">
          <Checkbox checked={sequential} onChange={handleSetSequential} />
          {t("picker.sequential")}
        </label>
        <div className="flex gap-1">
          <Button onClick={onCancel}>{t("common.cancel")}</Button>
          <Button onClick={handleConfirm} disabled={downloadBlocked} loading={isLoading}>
            {t("picker.download")}
          </Button>
        </div>
      </div>
    </section>
  );
}

export default PickerBody;
