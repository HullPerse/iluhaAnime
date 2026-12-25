import { reportBackgroundError } from "@hullperse/hp_utils/attempt";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useAsuraMySession } from "@/hooks/manga/asuraSession.hook";
import { readerButton } from "@/routes/components/manga/reader/chrome.reader";

export function AsuraMyAccountPanel() {
  const { t } = useI18n();
  const session = useAsuraMySession();
  const status = session.checking
    ? t("manga.library.loading")
    : session.signedIn
      ? t("manga.asura.signedIn")
      : t("manga.asura.signedOut");
  const login = () => {
    session.signIn().catch((error: unknown) => reportBackgroundError("manga.asura.login", error));
  };

  const logout = () => {
    session
      .signOut()
      .catch((error: unknown) => reportBackgroundError("manga.asura.session", error));
  };

  return (
    <section className="windows95-text flex flex-col gap-1" aria-label={t("manga.asura.account")}>
      <h3 className="font-bold">{t("manga.asura.account")}</h3>
      <p role="status">{status}</p>
      {session.error && (
        <p className="text-destructive" role="alert">
          {session.error}
        </p>
      )}
      <div className="flex gap-1">
        {!session.signedIn && (
          <Button disabled={session.pending} loading={session.pending} onClick={login}>
            {t("manga.asura.login")}
          </Button>
        )}
        {session.signedIn && (
          <Button disabled={session.pending} loading={session.pending} onClick={logout}>
            {t("manga.asura.logout")}
          </Button>
        )}
      </div>
    </section>
  );
}

export function AsuraMyAuthPrompt({ onRetry }: { onRetry: () => unknown }) {
  const { t } = useI18n();
  const session = useAsuraMySession();
  const login = async () => {
    if (await session.signIn()) onRetry();
  };

  const submit = () => {
    login().catch((error: unknown) => reportBackgroundError("manga.asura.login", error));
  };

  return (
    <div className="absolute inset-0 grid place-content-center gap-2 p-4 text-center" role="alert">
      <p className="text-sm">{t("manga.asura.auth")}</p>
      {session.error && (
        <p className="text-destructive text-xs" role="status">
          {session.error}
        </p>
      )}
      <div className="flex justify-center gap-1">
        <Button
          variant="ghost"
          className={readerButton}
          disabled={session.pending}
          loading={session.pending}
          onClick={submit}
        >
          {t("manga.asura.login")}
        </Button>
        {session.signedIn && (
          <Button variant="ghost" className={readerButton} onClick={() => onRetry()}>
            {t("manga.search.retry")}
          </Button>
        )}
      </div>
    </div>
  );
}
