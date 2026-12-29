import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

import NotifyRow from "@/routes/components/settings/notify.row.settings";

export function AnilistNotifyLists({
  handleIgnore,
  listsLoading,
  knownListNames,
  listsFailed,
  anilistNotifyListSet,
  anilistOff,
  toggleList,
}: {
  handleIgnore: () => void;
  listsLoading: boolean;
  knownListNames: string[];
  listsFailed: boolean;
  anilistNotifyListSet: Set<string> | null;
  anilistOff: boolean;
  toggleList: (name: string) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="mt-1 flex flex-col gap-0.5">
      <div className="flex items-center gap-1">
        <span className="windows95-text text-text text-xs font-bold">
          {t("settings.notifications.lists")}
        </span>
        <Button
          size="icon"
          className="size-5"
          hint={t("settings.notifications.lists.refresh")}
          onClick={handleIgnore}
          disabled={listsLoading}
        >
          <RefreshCw className="size-3" />
        </Button>
        {listsLoading && <span className="text-hint text-xs">{`${t("common.loading")}...`}</span>}
        {!listsLoading && knownListNames.length === 0 && listsFailed && (
          <span className="text-hint text-xs">{t("settings.notifications.lists.unavailable")}</span>
        )}
      </div>
      {knownListNames.map((name) => (
        <NotifyRow
          key={name}
          label={name}
          checked={anilistNotifyListSet === null || anilistNotifyListSet.has(name)}
          disabled={anilistOff}
          onChange={() => toggleList(name)}
        />
      ))}
    </div>
  );
}
