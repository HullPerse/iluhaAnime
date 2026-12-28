import type { ChangeEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useId, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { ANILIST_CLIENT_ID, buildAnilistAuthorizeUrl } from "@/config/system/auth.config";
import { useI18n } from "@/hooks/i18n.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import type { AniUser } from "@/types/anilist/anilist";

const handleOpenUrl: () => Promise<void> = () =>
  openUrl(buildAnilistAuthorizeUrl(ANILIST_CLIENT_ID));
const handleClick: () => Promise<void> = () => openUrl("https://anilist.co/settings/developer");

function AniListAuthModal({
  onAuth,
  onClose,
}: {
  onAuth: (user: AniUser) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const tokenErrorId = useId();
  const [token, setToken] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);

  const handleSubmit = async () => {
    if (!token.trim()) return;
    setLoading(true);
    setError("");
    await (async () => {
      const [user, error] = await attempt(anilistApi.login(token));

      if (error) setError(String(error));
      else onAuth(user);
    })().finally(() => {
      setLoading(false);
    });
  };

  const handleSetToken = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => setToken(e.target.value),
    [setToken],
  );

  return (
    <Modal header={t("anilist.auth.title")} onClose={onClose}>
      <div className="flex flex-col gap-2 p-1">
        <Button onClick={handleOpenUrl} className="w-full">
          {t("anilist.auth.browser")}
        </Button>
        <span className="windows95-text text-xs font-bold">{t("anilist.auth.manual")}</span>
        <ul className="windows95-text list-disc pl-4 text-xs">
          <li className="flex flex-row gap-1">
            {t("anilist.auth.step1")}{" "}
            <Button
              variant="bare"
              size="none"
              type="button"
              className="font-bold hover:cursor-pointer hover:underline"
              onClick={handleClick}
            >
              anilist.co/settings/developer
            </Button>
          </li>
          <li>{t("anilist.auth.step2")}</li>
          <li>
            {t("anilist.auth.step3")}{" "}
            <span className="text-text">https://anilist.co/api/v2/oauth/pin</span>
          </li>
          <li>{t("anilist.auth.step4")}</li>
          <li>
            {t("anilist.auth.step5")}{" "}
            <span className="text-text">
              https://anilist.co/api/v2/oauth/authorize?client_id=ВАШ_CLIENT_ID&response_type=token
            </span>
          </li>
          <li>{t("anilist.auth.step6")}</li>
          <li>{t("anilist.auth.step7")}</li>
        </ul>
        <label className="windows95-text text-xs font-bold" htmlFor="anilist-token">
          {t("anilist.auth.token.label")}
        </label>
        <Input
          id="anilist-token"
          placeholder={t("anilist.auth.token.placeholder")}
          value={token}
          aria-invalid={error !== "" || undefined}
          aria-describedby={error !== "" ? tokenErrorId : undefined}
          onChange={handleSetToken}
          onKeyDown={enterSubmit(() => {
            if (!loading) handleSubmit();
          })}
        />
        {error && (
          <span
            id={tokenErrorId}
            className="text-destructive windows95-text"
            title={error}
            role="alert"
          >
            {t("anilist.auth.failed")}
          </span>
        )}
        <div className="mt-1 flex justify-end gap-1">
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSubmit} disabled={!token.trim()} loading={loading}>
            {t("anilist.auth.save")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default AniListAuthModal;
