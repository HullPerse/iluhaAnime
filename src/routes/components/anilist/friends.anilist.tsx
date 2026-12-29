import { useCallback, useEffect, useMemo, useState } from "react";
import Modal from "@/components/shared/modal.component";
import { useFriendProfiles } from "@/hooks/anilist/friend/profiles.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { hasFreshCachedProfile } from "@/lib/core/anilist/friends.utils";
import type { ActivityDetailBundle } from "@/types/anilist/anilist";
import type { AniFriend, AniUserProfile } from "@/types/anilist/anilist";
import type { AniFriendsProps as Props } from "@/types/anilist/ui";
import { InlineDetail } from "@/routes/components/anilist/detail/inline.detail";
import { type FriendView } from "@/routes/components/anilist/friends/view.tabs.friends";
import FriendsList from "@/routes/components/anilist/friends/list.friends";
import FriendsPanel from "@/routes/components/anilist/friends/panel.friends";

function AniListFriendsModal({
  friends,
  selfUser,
  selfLists,
  selfFavourites,
  onAdd,
  onAddMany,
  onRemove,
  onViewLists,
  detail,
  onClose,
}: Props & { detail: ActivityDetailBundle }) {
  const { t } = useI18n();
  const [query, setQuery] = useState<string>("");
  const [profiles, setProfiles] = useState<Record<number, AniUserProfile>>({});
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [view, setView] = useState<FriendView>("profile");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const addedIds = useMemo<Set<number>>(
    () => new Set(friends.map((friend) => friend.id)),
    [friends],
  );

  useEffect(() => {
    setProfiles((current) => {
      const next = { ...current };

      for (const friend of friends) {
        if (friend.profile && hasFreshCachedProfile(friend)) next[friend.id] = friend.profile;
      }

      return next;
    });
  }, [friends]);

  const { fetchProfile, selectFriend, loadProfile } = useFriendProfiles({
    friends,
    profiles,
    setProfiles,
    setSelectedId,
    setLoading,
    setError,
    setProfileError,
    setRefreshing,
    setQuery,
    onAdd,
  });

  const selectedProfile = selectedId != null ? profiles[selectedId] : undefined;
  const selectedFriend =
    selectedId != null ? friends.find((friend) => friend.id === selectedId) : undefined;

  const compareTarget = view === "compare" ? (selectedFriend ?? null) : null;

  const compareFriend = (friend: AniFriend) => {
    selectFriend(friend);
    setView("compare");
  };

  const handleSetDetailId = useCallback<() => void>(() => setDetailId(null), [setDetailId]);

  if (detailId != null) {
    return (
      <InlineDetail
        initialId={detailId}
        detail={detail}
        onBack={handleSetDetailId}
        onClose={onClose}
      />
    );
  }

  return (
    <Modal
      header={t("anilist.friends.title")}
      onClose={onClose}
      className="max-w-[92vw]"
      contentClassName="min-h-0 overflow-hidden!"
      width="lg"
    >
      <div className="grid min-h-80 flex-1 grid-cols-1 gap-2 md:grid-cols-[minmax(13rem,0.8fr)_minmax(0,1.4fr)]">
        <FriendsList
          t={t}
          friends={friends}
          selectedId={selectedId}
          selectFriend={selectFriend}
          compareFriend={compareFriend}
          onViewLists={onViewLists}
          onRemove={onRemove}
        />

        <FriendsPanel
          query={query}
          setQuery={setQuery}
          loadProfile={loadProfile}
          t={t}
          loading={loading}
          selfUser={selfUser}
          setImportOpen={setImportOpen}
          importOpen={importOpen}
          addedIds={addedIds}
          onAddMany={onAddMany}
          error={error}
          selectedId={selectedId}
          view={view}
          setView={setView}
          compareTarget={compareTarget}
          selectedProfile={selectedProfile}
          selfLists={selfLists}
          selfFavourites={selfFavourites}
          setDetailId={setDetailId}
          selectedFriend={selectedFriend}
          profileError={profileError}
          refreshing={refreshing}
          onViewLists={onViewLists}
          fetchProfile={fetchProfile}
        />
      </div>
    </Modal>
  );
}

export default AniListFriendsModal;
