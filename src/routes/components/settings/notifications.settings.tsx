import { useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { anilistApi } from "@/api/anilist.api";
import { getMangaLibrary, UNASSIGNED_STATUS, mangaLibraryKey } from "@/api/manga.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { ignore } from "@/lib/core/shared/promise.utils";
import { anilistNotifsAtoms, setAnilistListNames } from "@/store/anilist.store";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

import { AnilistSection } from "@/routes/components/settings/notifications/anilist/section.notifications";
import { AppNotifications } from "@/routes/components/settings/notifications/app.notifications";
import { MangaNotifications } from "@/routes/components/settings/notifications/manga.notifications";
import { SystemNotifications } from "@/routes/components/settings/notifications/system.notifications";
import { TasksNotifications } from "@/routes/components/settings/notifications/tasks.notifications";
import { TorrentsNotifications } from "@/routes/components/settings/notifications/torrents.notifications";

function SettingsNotifications() {
  const notificationPopups = useCell(settingsAtoms.notificationPopups);
  const mangaBgRefresh = useCell(settingsAtoms.mangaBackgroundRefresh);
  const mangaNotifyStatuses = useCell(settingsAtoms.mangaNotifyStatuses);
  const anilistReleases = useCell(settingsAtoms.anilistReleaseNotifications);
  const notifyNewEpisodes = useCell(settingsAtoms.notifyNewEpisodes);
  const notifyStatusChanges = useCell(settingsAtoms.notifyStatusChanges);
  const notifyMediaStatus = useCell(settingsAtoms.notifyMediaStatus);
  const notifySubReplies = useCell(settingsAtoms.notifySubscribedReplies);
  const notifyMediaMerge = useCell(settingsAtoms.notifyMediaMerge);
  const notifySequel = useCell(settingsAtoms.notifySequel);
  const anilistPollIntvMin = useCell(settingsAtoms.anilistPollIntervalMin);
  const anilistNotifyLists = useCell(settingsAtoms.anilistNotifyLists);
  const notifyTorrentHealth = useCell(settingsAtoms.notifyTorrentHealth);
  const notifyOnComplete = useCell(settingsAtoms.notifyOnComplete);
  const notifyOnError = useCell(settingsAtoms.notifyOnError);
  const notifyUpscaleDone = useCell(settingsAtoms.notifyUpscaleDone);
  const notifyModelDownloads = useCell(settingsAtoms.notifyModelDownloads);
  const notifyBackup = useCell(settingsAtoms.notifyBackup);
  const notifyScanErrors = useCell(settingsAtoms.notifyScanErrors);
  const knownListNames = useCell(anilistNotifsAtoms.knownListNames);
  const listNamesQuery = useAppQuery("slow", {
    queryKey: queryKeys.anilistListNames(),
    queryFn: async () => {
      const user = await anilistApi.checkAuth();

      if (!user) throw new Error("not authenticated");
      const lists = await anilistApi.getLists(user.id, true);

      return lists.map((list) => list.name);
    },
    enabled: knownListNames.length === 0,
    staleTime: Infinity,
  });
  useEffect(() => {
    if (listNamesQuery.data) setAnilistListNames(listNamesQuery.data);
  }, [listNamesQuery.data]);
  const listsLoading = listNamesQuery.isLoading || listNamesQuery.isFetching;
  const listsFailed = listNamesQuery.isError;
  const popupsOff = notificationPopups === "off";
  const mangaStatuses = useQuery({
    queryKey: [...mangaLibraryKey, "all"],
    queryFn: () => getMangaLibrary(true),
    staleTime: 60_000,
  });
  const notifyStatuses = (mangaStatuses.data?.statuses ?? []).filter(
    ({ id }) => id !== UNASSIGNED_STATUS,
  );

  const toggleNotifyStatus = (id: string) => {
    const next = mangaNotifyStatuses.includes(id)
      ? mangaNotifyStatuses.filter((value) => value !== id)
      : [...mangaNotifyStatuses, id];
    patchSettings({ mangaNotifyStatuses: next });
  };

  const toggleList = (name: string) => {
    const current = anilistNotifyLists ?? knownListNames;
    const next = current.includes(name) ? current.filter((n) => n !== name) : [...current, name];
    patchSettings({ anilistNotifyLists: next.length === knownListNames.length ? null : next });
  };

  const anilistOff = !anilistReleases;
  const mangaNotifyStatusSet = new Set(mangaNotifyStatuses);
  const anilistNotifyListSet = anilistNotifyLists === null ? null : new Set(anilistNotifyLists);

  const handleIgnore = useCallback<() => void>(
    () => ignore(listNamesQuery.refetch()),
    [listNamesQuery],
  );

  return (
    <div className="flex flex-col gap-3">
      <SystemNotifications notificationPopups={notificationPopups} />
      <MangaNotifications
        mangaBgRefresh={mangaBgRefresh}
        notifyStatuses={notifyStatuses}
        mangaNotifyStatusSet={mangaNotifyStatusSet}
        toggleNotifyStatus={toggleNotifyStatus}
        statusesLoaded={mangaStatuses.isSuccess}
      />
      <AnilistSection
        anilistReleases={anilistReleases}
        notifyNewEpisodes={notifyNewEpisodes}
        anilistOff={anilistOff}
        notifyStatusChanges={notifyStatusChanges}
        notifyMediaStatus={notifyMediaStatus}
        notifySubReplies={notifySubReplies}
        notifyMediaMerge={notifyMediaMerge}
        notifySequel={notifySequel}
        anilistPollIntvMin={anilistPollIntvMin}
        handleIgnore={handleIgnore}
        listsLoading={listsLoading}
        knownListNames={knownListNames}
        listsFailed={listsFailed}
        anilistNotifyListSet={anilistNotifyListSet}
        toggleList={toggleList}
      />
      <TorrentsNotifications
        notifyTorrentHealth={notifyTorrentHealth}
        notifyOnComplete={notifyOnComplete}
        popupsOff={popupsOff}
        notifyOnError={notifyOnError}
      />
      <TasksNotifications
        notifyUpscaleDone={notifyUpscaleDone}
        notifyModelDownloads={notifyModelDownloads}
        notifyBackup={notifyBackup}
      />
      <AppNotifications notifyScanErrors={notifyScanErrors} />
    </div>
  );
}

export default SettingsNotifications;
