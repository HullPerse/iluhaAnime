import { useCallback } from "react";
import { Key, LogOut, UserPlus } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { AuthSearchProps as Props } from "@/types/search/search";

function SearchAuthButtons({
  source,
  rutrackerAuth,
  nekobtAuth,
  eraiAuth,
  onLoginOpen,
  onApiModalOpen,
  onEraiLoginOpen,
  onLogout,
  onNekoBtLogout,
  onEraiLogout,
  layout = "toolbar",
}: Props) {
  const { t } = useI18n();
  const titlebar = layout === "titlebar";
  const iconButtonClass = titlebar ? "size-4" : undefined;
  const iconClass = titlebar ? "size-3" : undefined;

  const handleClick = useCallback<() => Promise<void>>(() => {
    if (source === "rutracker") return onLogout();

    if (source === "nekobt") return onNekoBtLogout();

    return onEraiLogout();
  }, [source, onLogout, onNekoBtLogout, onEraiLogout]);

  return (
    <>
      {source === "erai-raws" && !eraiAuth && (
        <Button
          variant="default"
          size="icon"
          className={iconButtonClass}
          hint={t("search.login")}
          onClick={onEraiLoginOpen}
        >
          <UserPlus className={iconClass} />
        </Button>
      )}

      {source === "rutracker" && !rutrackerAuth && (
        <Button
          variant="default"
          size="icon"
          className={iconButtonClass}
          hint={t("search.login")}
          onClick={onLoginOpen}
        >
          <UserPlus className={iconClass} />
        </Button>
      )}
      {source === "nekobt" && !nekobtAuth && (
        <Button
          variant="default"
          size="icon"
          className={iconButtonClass}
          hint={t("search.nekobt.title")}
          onClick={onApiModalOpen}
        >
          <Key className={iconClass} />
        </Button>
      )}

      {((source === "nekobt" && nekobtAuth) ||
        (source === "rutracker" && rutrackerAuth) ||
        (source === "erai-raws" && eraiAuth)) && (
        <Button
          size="icon"
          variant="error"
          className={iconButtonClass}
          hint={t("search.logout")}
          onClick={handleClick}
        >
          <LogOut className={iconClass} />
        </Button>
      )}
    </>
  );
}

export default SearchAuthButtons;
