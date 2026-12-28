import { User } from "lucide-react";

import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function LoginView({ onLogin }: { onLogin: () => void }) {
  const { t } = useI18n();

  return (
    <EmptyState
      icon={User}
      title={t("anilist.route.login.prompt")}
      action={<Button onClick={onLogin}>{t("anilist.route.login")}</Button>}
      framed={false}
      className="flex-1"
    />
  );
}
