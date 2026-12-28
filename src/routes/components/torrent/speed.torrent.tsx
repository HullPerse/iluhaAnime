import type { ChangeEvent } from "react";
import { useCallback } from "react";
import { ArrowDown, ArrowUp, Check } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import type { SpeedTorrentProps as Props } from "@/types/torrent/torrent";

function SpeedLimitForm({
  limits,
  downloadInput,
  uploadInput,
  onDownloadChange,
  onUploadChange,
  onApply,
}: Props) {
  const effective = (input: string) => (input === "" ? null : Number(input));
  const { t } = useI18n();
  const invalid =
    (downloadInput !== "" && !(Number(downloadInput) > 0)) ||
    (uploadInput !== "" && !(Number(uploadInput) > 0));

  const handleChange = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => {
      if (e.target.value === "" || /^\d+$/.test(e.target.value)) {
        onDownloadChange(e.target.value);
      }
    },
    [onDownloadChange],
  );
  const handleInputChange = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (e) => {
      if (e.target.value === "" || /^\d+$/.test(e.target.value)) {
        onUploadChange(e.target.value);
      }
    },
    [onUploadChange],
  );

  return (
    <section className="windows95-active-border bg-primary flex items-center gap-2 p-1">
      <span className="windows95-text">
        <ArrowDown />
      </span>
      <Input
        type="number"
        className="w-16"
        placeholder={t("torrent.limits.unit")}
        aria-label={t("torrent.limits.download")}
        value={downloadInput}
        onChange={handleChange}
        onKeyDown={enterSubmit(onApply)}
        onBlur={onApply}
      />
      <span className="windows95-text">
        <ArrowUp />
      </span>
      <Input
        type="number"
        className="w-16"
        placeholder={t("torrent.limits.unit")}
        aria-label={t("torrent.limits.upload")}
        value={uploadInput}
        onChange={handleInputChange}
        onKeyDown={enterSubmit(onApply)}
        onBlur={onApply}
      />
      <Button
        size="icon"
        className="windows95-text size-6"
        onClick={onApply}
        disabled={
          effective(downloadInput) === limits.download && effective(uploadInput) === limits.upload
        }
        hint={invalid ? t("torrent.limits.invalid") : t("torrent.limits.apply")}
      >
        <Check className="size-4" />
      </Button>
      {invalid && <span className="text-destructive text-xs">{t("torrent.limits.invalid")}</span>}
    </section>
  );
}

export default SpeedLimitForm;
