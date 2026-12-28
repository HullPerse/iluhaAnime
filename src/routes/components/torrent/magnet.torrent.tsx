import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { isArray } from "@hullperse/hp_utils/is";
import { useEffect, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { MAGNET_RX } from "@/config/system/common.config";
import { useI18n } from "@/hooks/i18n.hook";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import type { MagnetTorrentProps as Props } from "@/types/torrent/torrent";

function AddTorrentModal({ open, initialMagnet, onClose, onAddMagnet, onAddFiles }: Props) {
  const [magnetInput, setMagnetInput] = useState<string>("");
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;

    if (initialMagnet) {
      setMagnetInput(initialMagnet);

      return;
    }

    let active = true;
    (async () => {
      const [text, error] = await attempt(readText());

      if (!active) return;

      if (error) {
        reportBackgroundError("magnet.clipboard", error);

        return;
      }

      if (text && MAGNET_RX.test(text.trim())) {
        setMagnetInput(text.trim());
      }
    })();

    return () => {
      active = false;
    };
  }, [open, initialMagnet]);

  if (!open) return null;

  const handleClose = () => {
    onClose();
    setMagnetInput("");
  };

  return (
    <Modal header={t("torrent.add.title")} onClose={handleClose} className="w-xl">
      <div className="flex flex-col gap-2 py-2">
        <span className="windows95-text">{t("torrent.magnet.link")}</span>
        <Input
          className="w-full"
          placeholder="magnet:?xt=urn:btih:..."
          value={magnetInput}
          onChange={(e) => setMagnetInput(e.target.value)}
          onKeyDown={enterSubmit(() => {
            if (magnetInput.trim()) {
              handleClose();
              onAddMagnet(magnetInput.trim());
            }
          })}
        />
        <div className="mt-1 flex items-center gap-1">
          <Button
            onClick={async () => {
              const selection = await openDialog({
                multiple: true,
                filters: [{ name: "Torrent", extensions: ["torrent"] }],
              });
              let files: string[] = [];

              if (selection !== null) {
                files = isArray(selection) ? selection : [selection];
              }

              if (files.length > 0) {
                handleClose();
                onAddFiles(files);
              }
            }}
          >
            {t("torrent.choose.file")}
          </Button>
        </div>
        <div className="mt-2 flex justify-end gap-1">
          <Button onClick={handleClose}>{t("common.cancel")}</Button>
          <Button
            onClick={() => {
              if (magnetInput.trim()) {
                handleClose();
                onAddMagnet(magnetInput.trim());
              }
            }}
            disabled={!magnetInput.trim()}
          >
            {t("common.continue")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default AddTorrentModal;
