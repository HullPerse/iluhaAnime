import { Check, ClipboardCopy } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { Input } from "@/components/ui/input.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { ScreenshotFormat } from "@/types/core/screenshot";

function ModalFields({
  t,
  name,
  handleSetName,
  format,
  handleSetFormat,
  formatOptions,
  openFolder,
  setOpenFolder,
  handleCopy,
  copied,
  copying,
  handleSave,
  canSave,
  saving,
}: {
  t: ReturnType<typeof useI18n>["t"];
  name: string;
  handleSetName: (event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  format: ScreenshotFormat;
  handleSetFormat: (value: ScreenshotFormat) => void;
  formatOptions: { value: ScreenshotFormat; label: string }[];
  openFolder: boolean;
  setOpenFolder: React.Dispatch<React.SetStateAction<boolean>>;
  handleCopy: () => Promise<void>;
  copied: boolean;
  copying: boolean;
  handleSave: () => Promise<void>;
  canSave: boolean;
  saving: boolean;
}) {
  return (
    <>
      <div className="flex flex-row gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="windows95-text text-xs">{t("screenshot.name")}</span>
          <Input value={name} onChange={handleSetName} aria-label={t("screenshot.name")} />
        </div>
        <div className="flex w-40 shrink-0 flex-col gap-1">
          <span className="windows95-text text-xs">{t("screenshot.format")}</span>
          <Select
            value={format}
            onChange={handleSetFormat}
            options={formatOptions}
            label={t("screenshot.format")}
          />
        </div>
      </div>
      <div className="flex flex-row items-center gap-1">
        <Checkbox
          checked={openFolder}
          onChange={setOpenFolder}
          aria-label={t("screenshot.open.folder")}
        />
        <span className="windows95-text text-xs">{t("screenshot.open.folder")}</span>
      </div>
      <section className="mt-auto flex w-full flex-row items-center justify-between gap-2">
        <Button variant="outline" onClick={handleCopy} disabled={copied || copying}>
          {copied ? <Check /> : <ClipboardCopy />}
          {copied ? t("screenshot.copy.done") : t("screenshot.copy")}
        </Button>
        <Button variant="success" onClick={handleSave} disabled={!canSave} loading={saving}>
          {t("screenshot.save")}
        </Button>
      </section>
    </>
  );
}

export default ModalFields;
