import type { StatsTab } from "@/types/anilist/stats.anilist";
import { TabButtons } from "@/routes/components/anilist/stats/modal/tabs.modal";

function StatsTabs({
  tab,
  setTab,
  manga,
}: {
  tab: StatsTab;
  setTab: React.Dispatch<React.SetStateAction<StatsTab>>;
  manga: boolean;
}) {
  return <TabButtons tab={tab} onTab={setTab} manga={manga} />;
}

export default StatsTabs;
