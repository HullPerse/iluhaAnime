import { AnilistNotifyLists } from "@/routes/components/settings/notifications/anilist/lists.notifications";
import { AnilistNotifyRows } from "@/routes/components/settings/notifications/anilist/rows.notifications";
import { NotificationsHeader } from "@/routes/components/settings/notifications/header.notifications";

export function AnilistSection({
  anilistReleases,
  notifyNewEpisodes,
  anilistOff,
  notifyStatusChanges,
  notifyMediaStatus,
  notifySubReplies,
  notifyMediaMerge,
  notifySequel,
  anilistPollIntvMin,
  handleIgnore,
  listsLoading,
  knownListNames,
  listsFailed,
  anilistNotifyListSet,
  toggleList,
}: {
  anilistReleases: boolean;
  notifyNewEpisodes: boolean;
  anilistOff: boolean;
  notifyStatusChanges: boolean;
  notifyMediaStatus: boolean;
  notifySubReplies: boolean;
  notifyMediaMerge: boolean;
  notifySequel: boolean;
  anilistPollIntvMin: number;
  handleIgnore: () => void;
  listsLoading: boolean;
  knownListNames: string[];
  listsFailed: boolean;
  anilistNotifyListSet: Set<string> | null;
  toggleList: (name: string) => void;
}) {
  return (
    <section className="ui-panel" data-find-section="notifications.anilist">
      <NotificationsHeader
        titleKey="settings.notifications.group.anilist"
        sectionId="notifications.anilist"
      />
      <div className="flex flex-col gap-0.5 p-2">
        <AnilistNotifyRows
          anilistReleases={anilistReleases}
          notifyNewEpisodes={notifyNewEpisodes}
          anilistOff={anilistOff}
          notifyStatusChanges={notifyStatusChanges}
          notifyMediaStatus={notifyMediaStatus}
          notifySubReplies={notifySubReplies}
          notifyMediaMerge={notifyMediaMerge}
          notifySequel={notifySequel}
          anilistPollIntvMin={anilistPollIntvMin}
        />
        <AnilistNotifyLists
          handleIgnore={handleIgnore}
          listsLoading={listsLoading}
          knownListNames={knownListNames}
          listsFailed={listsFailed}
          anilistNotifyListSet={anilistNotifyListSet}
          anilistOff={anilistOff}
          toggleList={toggleList}
        />
      </div>
    </section>
  );
}
