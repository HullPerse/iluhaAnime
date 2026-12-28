import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useAsuraMySession } from "@/hooks/manga/asura.session.hook";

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
