import Tabs from "@/components/shared/tabs.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { CompareSummary } from "@/types/core/compare";
import { getCompareTabKey } from "@/config/anilist/compare.config";
import type { CompareTab } from "@/types/anilist/compare";

export function CompareTabs({
  tab,
  summary,
  friendName,
  onTab,
}: {
  tab: CompareTab;
  summary: CompareSummary;
  friendName: string;
  onTab: (tab: CompareTab) => void;
}) {
  const { t } = useI18n();
  const tabs = [
    {
      id: "shared",
      label: `${t(getCompareTabKey("shared"))} (${summary.shared.length})`,
    },
    {
      id: "mine",
      label: `${t(getCompareTabKey("mine"))} (${summary.onlyMine.length})`,
    },
    {
      id: "friend",
      label: `${t("anilist.compare.only.name", { name: friendName })} (${summary.onlyFriend.length})`,
    },
  ] satisfies readonly { id: CompareTab; label: string }[];

  return (
    <div className="border-muted shrink-0 border-t p-2">
      <Tabs ariaLabel={t("anilist.compare.compare")} tabs={tabs} activeTab={tab} onChange={onTab} />
    </div>
  );
}
