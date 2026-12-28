import type { ChangeEvent } from "react";
import { useCallback, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { PasswordInput } from "@/components/ui/password.component";
import { useI18n } from "@/hooks/i18n.hook";
import { mapError } from "@/lib/core/torrent/rutracker.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import { settingsAtoms } from "@/store/settings.store";

function RutrackerLoginModal({
  setRutrackerAuth,
  setShowLogin,
}: {
  setRutrackerAuth: (value: boolean) => void;
  setShowLogin: (value: boolean) => void;
}) {
  const { t } = useI18n();
  const rutrackerProxy = useCell(settingsAtoms.searchProxyUrls)["rutracker"] ?? "";
  const [mode, setMode] = useState<"login" | "browser">(
    rutrackerProxy.trim() ? "browser" : "login",
  );
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);

  const handleSuccess = () => {
    setRutrackerAuth(true);
    setShowLogin(false);
  };

  const handleClose = () => {
    setShowLogin(false);
  };

  const handleLogin = async () => {
    if (!username.trim() || !password.trim()) return;
    setLoading(true);
    setError("");
    await (async () => {
      const [, error] = await attempt(torrentApi.rutrackerLogin(username, password));

      if (error) {
        setError(mapError(error, t));

        if (error.message.trim().startsWith("blocked:")) setMode("browser");
      } else handleSuccess();
    })().finally(() => {
      setLoading(false);
    });
  };

  const handleOpenBrowser = async () => {
    setLoading(true);
    setError("");
    await (async () => {
      const [, error] = await attempt(torrentApi.rutrackerWebviewLogin());

      if (error) setError(mapError(error, t));
    })().finally(() => {
      setLoading(false);
    });
  };

  const saveBrowserSession = async () => {
    setLoading(true);
    setError("");
    await (async () => {
      const [, error] = await attempt(torrentApi.rutrackerFinishLogin());

      if (error) setError(mapError(error, t));
      else handleSuccess();
    })().finally(() => {
      setLoading(false);
    });
  };

  const handleClick = useCallback<() => void>(() => {
    setMode("login");
    setError("");
  }, [setMode, setError]);
  const handleButtonClick = useCallback<() => void>(() => {
    setMode("browser");
    setError("");
  }, [setMode, setError]);
  const handleSetUsername = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setUsername(e.target.value), [setUsername]);
  const handleSetPassword = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((e) => setPassword(e.target.value), [setPassword]);

  return (
    <Modal header={t("search.rutracker.title")} onClose={handleClose} className="w-xl">
      <div className="flex flex-col gap-2 p-1">
        <div className="flex gap-1">
          <Button
            variant={mode === "login" ? "default" : "ghost"}
            size="default"
            onClick={handleClick}
            disabled={mode === "login"}
          >
            {t("search.rutracker.login.tab")}
          </Button>
          <Button
            variant={mode === "browser" ? "default" : "ghost"}
            size="default"
            onClick={handleButtonClick}
            disabled={mode === "browser"}
          >
            {t("search.rutracker.browser.tab")}
          </Button>
        </div>

        {mode === "login" ? (
          <div className="flex flex-col gap-2">
            <Input
              placeholder={t("search.rutracker.username")}
              aria-label={t("search.rutracker.username")}
              value={username}
              onChange={handleSetUsername}
              onKeyDown={enterSubmit(() => {
                if (!loading) handleLogin();
              })}
            />
            <PasswordInput
              placeholder={t("search.rutracker.password")}
              aria-label={t("search.rutracker.password")}
              value={password}
              onChange={handleSetPassword}
              onKeyDown={enterSubmit(() => {
                if (!loading) handleLogin();
              })}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Button onClick={handleOpenBrowser} loading={loading}>
              {t("search.rutracker.open.browser")}
            </Button>
          </div>
        )}

        {error && <span className="text-destructive windows95-text">{error}</span>}
        <div className="mt-1 flex justify-end gap-1">
          <Button onClick={handleClose}>{t("common.cancel")}</Button>
          {mode === "login" ? (
            <Button
              onClick={handleLogin}
              disabled={!username.trim() || !password.trim()}
              loading={loading}
            >
              {t("search.rutracker.login")}
            </Button>
          ) : (
            <Button onClick={saveBrowserSession} loading={loading}>
              {t("search.rutracker.save.browser.session")}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export default RutrackerLoginModal;
