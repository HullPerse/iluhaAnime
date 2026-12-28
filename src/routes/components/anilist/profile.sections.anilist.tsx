import { useMemo } from "react";

import { listStatusLabels } from "@/config/system/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import { filterEntries, getStatusColor } from "@/lib/anilist/entries.utils";
import type { LocalMediaFilter } from "@/types/anilist/entries";
import { ALL_LISTS_ID, collectAllEntries } from "@/lib/anilist/anilist.group.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import AniListFriendHeader from "@/routes/components/anilist/friend/header.friend";
import AniListListsRow from "@/routes/components/anilist/lists.anilist";
import AniListLocalFilterBar from "@/routes/components/anilist/local.filter.anilist";
import AniListSortBar from "@/routes/components/anilist/sort.anilist";
import AniListProfileHeader from "@/routes/components/anilist/user/header.user";
import type {
  AniListEntry,
  AniListFilters,
  AniListSort,
  AniListSource,
} from "@/types/anilist/anilist";

function AniListProfSecs({
  source,
  isLoading,
  isLocal,
  global,
  currentList,
  onSelectList,
  searchTerms,
  sort,
  onSortChange,
  hasFavourites,
  grouped,
  groupByStatus,
  onGroupChange,
  displayMode,
  onDisplayChange,
  onActivityFeed,
  onFavourites,
  onRandom,
  onSpotlight,
  onStats,
  onBrowse,
  onRecs,
  onPrefetch,
  onFriends,
  onLogout,
  onBackToSelf,
  filters,
  localFilter,
  localFilterCount,
  onClearLocalFilter,
  onSearchLocalFilterGlobally,
}: {
  source: AniListSource;
  isLoading: boolean;
  isLocal: boolean;
  global: boolean;
  currentList: string;
  onSelectList: (name: string) => void;
  searchTerms: string;
  sort: AniListSort;
  onSortChange: (sort: AniListSort) => void;
  hasFavourites: boolean;
  grouped: boolean;
  groupByStatus: boolean;
  onGroupChange: (grouped: boolean) => void;
  displayMode: "scroll" | "pagination";
  onDisplayChange: (mode: "scroll" | "pagination") => void;
  onActivityFeed: () => void;
  onFavourites: () => void;
  onRandom: () => void;
  onSpotlight: () => void;
  onStats: () => void;
  onBrowse: () => void;
  onRecs: () => void;
  onPrefetch: () => void;
  onFriends: () => void;
  onLogout: () => void;
  onBackToSelf: () => void;
  filters: AniListFilters;
  localFilter: LocalMediaFilter | null;
  localFilterCount: number;
  onClearLocalFilter: () => void;
  onSearchLocalFilterGlobally: () => void;
}) {
  const { t } = useI18n();
  const { caps, friend, friendProfile, lists, mode, user } = source;
  const showProfile = !!user && !global && !isLocal;
  const showListBar = !!user && !global && lists.length > 0;
  const listTabs = useMemo<{ id: string; label: string; color: string | null }[]>(() => {
    const count = (entries: AniListEntry[]) =>
      filterEntries(entries, searchTerms, global, filters, localFilter).length;
    const tabs: { id: string; label: string; color: string | null }[] = lists
      .filter((item) => item.entries.length > 0)
      .map((item) => {
        const label = t(toLocaleKey(listStatusLabels[item.name.toUpperCase()] ?? item.name));
        const color = getStatusColor(item.name.toUpperCase());

        return { id: item.name, label: `${label} (${count(item.entries)})`, color };
      });
    const allCount = count(collectAllEntries(lists));
    tabs.unshift({
      id: ALL_LISTS_ID,
      label: `${t("anilist.lists.all")} (${allCount})`,
      color: null,
    });

    return tabs;
  }, [lists, searchTerms, global, filters, localFilter, t]);

  return (
    <>
      {showProfile &&
        (mode === "friend" && friend ? (
          <AniListFriendHeader
            friend={friend}
            profile={friendProfile}
            loadingList={isLoading}
            onBack={onBackToSelf}
          />
        ) : (
          user && (
            <AniListProfileHeader
              user={user}
              loadingList={isLoading}
              onStatsOpen={onStats}
              onBrowseOpen={onBrowse}
              onRecsOpen={onRecs}
              onPrefetchOpen={onPrefetch}
              onFriendsOpen={onFriends}
              onLogout={onLogout}
            />
          )
        ))}

      {!isLoading && showListBar && !grouped && (
        <AniListListsRow tabs={listTabs} activeTab={currentList} onChange={onSelectList} />
      )}

      {localFilter && !global && (
        <AniListLocalFilterBar
          filter={localFilter}
          count={localFilterCount}
          onClear={onClearLocalFilter}
          onSearchGlobally={onSearchLocalFilterGlobally}
        />
      )}

      {showListBar && (
        <AniListSortBar
          sort={sort}
          onSortChange={onSortChange}
          onActivityOpen={onActivityFeed}
          onFavouritesOpen={onFavourites}
          onRandom={onRandom}
          onSpotlight={onSpotlight}
          hasFavourites={hasFavourites}
          groupByStatus={groupByStatus}
          onGroupChange={onGroupChange}
          displayMode={displayMode}
          onDisplayChange={onDisplayChange}
          showActions={caps.listActions}
        />
      )}
    </>
  );
}

export default AniListProfSecs;
