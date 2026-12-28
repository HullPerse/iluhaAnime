import type { ChangeEvent } from "react";
import { useCallback, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { enterSubmit } from "@/lib/ui/keyboard.utils";

function NekoBtApiModal({
  setNekoBtAuth,
  setShowApiModal,
}: {
  setNekoBtAuth: (value: boolean) => void;
  setShowApiModal: (value: boolean) => void;
}) {
  const { t } = useI18n();
  const [apiKey, setApiKey] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);

  const handleSuccess = () => {
    setNekoBtAuth(true);
    setShowApiModal(false);
  };

  const handleClose = () => {
    setShowApiModal(false);
  };

  const handleSubmit = async () => {
    if (!apiKey.trim()) return;
    setLoading(true);
    setError("");
    await (async () => {
      const [, error] = await attempt(torrentApi.nekobtSetApiKey(apiKey));

      if (error) setError(String(error));
      else handleSuccess();
    })().finally(() => {
      setLoading(false);
    });
  };

  const handleSetApiKey = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => setApiKey(e.target.value),
    [setApiKey],
  );

  return (
    <Modal header={t("search.nekobt.title")} onClose={handleClose} className="w-xl">
      <div className="flex flex-col gap-2 p-1">
        <span className="windows95-text">{t("search.nekobt.api.key")}</span>
        <Input
          placeholder={t("search.nekobt.placeholder")}
          aria-label={t("search.nekobt.api.key")}
          value={apiKey}
          onChange={handleSetApiKey}
          onKeyDown={enterSubmit(() => {
            if (!loading) handleSubmit();
          })}
        />
        {error && <span className="text-destructive windows95-text">{error}</span>}
        <div className="mt-1 flex justify-end gap-1">
          <Button onClick={handleClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSubmit} loading={loading}>
            {t("search.nekobt.save")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default NekoBtApiModal;
