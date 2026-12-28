import type { ChangeEvent } from "react";
import { Check } from "lucide-react";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { getTorrentLimits, setTorrentLimits } from "@/store/download.store";

export function TorrentLimitsSection({ id, infoHash }: { id: number; infoHash?: string }) {
  const { t } = useI18n();
  const [downloadInput, setDownloadInput] = useState<string>("");
  const [uploadInput, setUploadInput] = useState<string>("");
  useEffect(() => {
    let cancelled = false;
    getTorrentLimits(id)
      .then((limits) => {
        if (cancelled) return null;

        if (limits.downloadBps !== null) {
          setDownloadInput(String(Math.round(limits.downloadBps / 1024)));
        }

        if (limits.uploadBps !== null) {
          setUploadInput(String(Math.round(limits.uploadBps / 1024)));
        }

        return null;
      })
      .catch((error: unknown) =>
        reportBackgroundError("srcroutescomponentstorrentsectionslimits.sections", error),
      );

    return () => {
      cancelled = true;
    };
  }, [id]);
  const applyLimits = () => {
    const download = downloadInput === "" ? null : Number(downloadInput);
    const upload = uploadInput === "" ? null : Number(uploadInput);

    if (download !== null && (!Number.isFinite(download) || download <= 0)) return;

    if (upload !== null && (!Number.isFinite(upload) || upload <= 0)) return;
    setTorrentLimits(id, { download, upload }, infoHash);
  };

  const invalid =
    (downloadInput !== "" && !(Number(downloadInput) > 0)) ||
    (uploadInput !== "" && !(Number(uploadInput) > 0));

  const handleChange = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => setDownloadInput(e.target.value),
    [setDownloadInput],
  );
  const handleSetUploadInput = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setUploadInput(e.target.value), [setUploadInput]);

  return (
    <div className="flex flex-row flex-wrap items-center gap-1">
      <span className="windows95-text text-xs">{t("torrent.limits")}</span>
      <Input
        className="h-5 w-16 text-xs"
        placeholder="DL"
        value={downloadInput}
        onChange={handleChange}
      />
      <Input
        className="h-5 w-16 text-xs"
        placeholder="UL"
        value={uploadInput}
        onChange={handleSetUploadInput}
      />
      <Button
        size="icon"
        className="size-5"
        hint={invalid ? t("torrent.limits.invalid") : t("torrent.limits.apply")}
        onClick={applyLimits}
      >
        <Check className="size-3" />
      </Button>
      {invalid && <span className="text-destructive text-xs">{t("torrent.limits.invalid")}</span>}
    </div>
  );
}
