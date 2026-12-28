import { createMatch } from "@hullperse/hp_utils/match";
import Tabs from "@/components/shared/tabs.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { FriendView } from "@/types/anilist/anilist.ui";

const VIEWS: readonly FriendView[] = ["profile", "compare"];

const getViewLabel = createMatch<FriendView>().exhaustive({
  profile: "anilist.compare.profile",
  compare: "anilist.compare.compare",
});

export type { FriendView } from "@/types/anilist/anilist.ui";

export function ViewTabs({
  view,
  onChange,
}: {
  view: FriendView;
  onChange: (next: FriendView) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="shrink-0">
      <Tabs
        ariaLabel={t("anilist.friends.title")}
        tabs={VIEWS.map((value) => ({
          id: value,
          label: t(getViewLabel(value)),
        }))}
        activeTab={view}
        onChange={onChange}
      />
    </div>
  );
}
