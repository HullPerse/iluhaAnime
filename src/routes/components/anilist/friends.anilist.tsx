import { cn } from "cn";
import { ArrowLeftRight, List, Trash2, UserPlus, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import Modal from "@/components/shared/modal.component";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { hasFreshCachedProfile } from "@/lib/core/anilist/friends.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { cacheAnilistProfile } from "@/store/anilist.store";
import type { ActivityDetailBundle } from "@/types/anilist/anilist";
import type { AniFriend, AniUserProfile } from "@/types/anilist/anilist";
import type { AniFriendsProps as Props } from "@/types/anilist/anilist.ui";

import { InlineDetail } from "@/routes/components/anilist/detail/inline.detail";
import { ViewTabs, type FriendView } from "@/routes/components/anilist/friends/view.tabs.friends";
import { ComparePanel } from "@/routes/components/anilist/friends/compare.panel.friends";
import { FriendPreview } from "@/routes/components/anilist/friends/friend.preview.friends";
import { FollowingImportPanel } from "@/routes/components/anilist/friends/following.import.panel.friends";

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
    [friends]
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

  const fetchProfile = async (friend: AniFriend, force = false): Promise<void> => {
    setRefreshing(true);
    setProfileError(null);
    await (async () => {
      const [profile, fetchError] = await attempt(anilistApi.getProfile(friend.id));

      if (fetchError) {
        if (force || !friend.profile) setProfileError(fetchError.message);

        return;
      }

      setProfiles((current) => ({ ...current, [profile.id]: profile }));
      cacheAnilistProfile(profile);
    })().finally(() => {
      setRefreshing(false);
    });
  };

  const selectFriend = (friend: AniFriend) => {
    setSelectedId(friend.id);
    setProfileError(null);

    if (!profiles[friend.id] && friend.profile) {
      const cached = friend.profile;
      setProfiles((current) => ({ ...current, [friend.id]: cached }));
    }

    if (!hasFreshCachedProfile(friend)) ignore(fetchProfile(friend));
  };

  const loadProfile = async (value: string, force = false) => {
    const input = value.trim();

    if (!input) return;
    const id = /^\d+$/.test(input) ? Number(input) : undefined;
    const cachedFriend = friends.find((friend) =>
      id === undefined
        ? friend.name.toLocaleLowerCase() === input.toLocaleLowerCase()
        : friend.id === id
    );

    if (!force && cachedFriend) {
      selectFriend(cachedFriend);
      setQuery("");

      return;
    }

    setLoading(true);
    setError(null);
    await (async () => {
      const [profile, fetchError] = await attempt(
        anilistApi.getProfile(id, id === undefined ? input : undefined)
      );

      if (fetchError) setError(fetchError.message);
      else {
        setProfiles((current) => ({ ...current, [profile.id]: profile }));
        setSelectedId(profile.id);
        onAdd(profile);
        setQuery("");
      }
    })().finally(() => {
      setLoading(false);
    });
  };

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
        <renderParts.part1 t={t} friends={friends} selectedId={selectedId} selectFriend={selectFriend} compareFriend={compareFriend} onViewLists={onViewLists} onRemove={onRemove} />

        <renderParts.part2 query={query} setQuery={setQuery} loadProfile={loadProfile} t={t} loading={loading} selfUser={selfUser} setImportOpen={setImportOpen} importOpen={importOpen} addedIds={addedIds} onAddMany={onAddMany} error={error} selectedId={selectedId} view={view} setView={setView} compareTarget={compareTarget} selectedProfile={selectedProfile} selfLists={selfLists} selfFavourites={selfFavourites} setDetailId={setDetailId} selectedFriend={selectedFriend} profileError={profileError} refreshing={refreshing} onViewLists={onViewLists} fetchProfile={fetchProfile} />
      </div>
    </Modal>
  );
}

export default AniListFriendsModal;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t, friends, selectedId, selectFriend, compareFriend, onViewLists, onRemove,
}: {
  t: ReturnType<typeof useI18n>["t"];
  friends: import("@/types/anilist/anilist").AniFriend[];
  selectedId: number | null;
  selectFriend: (friend: import("@/types/anilist/anilist").AniFriend) => void;
  compareFriend: (friend: import("@/types/anilist/anilist").AniFriend) => void;
  onViewLists: (friend: import("@/types/anilist/anilist").AniFriend) => void;
  onRemove: (id: number) => void;
}) {
  return (
    <section className="windows95-border bg-field flex min-h-0 flex-col p-1">
          <div className="bg-secondary text-title-text mb-1 flex shrink-0 items-center gap-1 px-1 py-0.5">
            <Users className="size-3" />
            <span className="windows95-font text-xs">{t("anilist.friends.list")}</span>
          </div>
          <div className="flex min-h-0 flex-1 scrollbar-gutter-stable flex-col gap-1 overflow-y-auto">
            {friends.length === 0 ? (
              <EmptyState icon={Users} title={t("anilist.friends.empty")} className="p-2" />
            ) : (
              friends.map((friend) => (
                <div
                  key={friend.id}
                  className={cn(
                    "hover:bg-surface flex items-center gap-1 p-1",
                    selectedId === friend.id && "bg-surface"
                  )}
                >
                  <Button
                    variant="bare"
                    size="none"
                    onClick={() => selectFriend(friend)}
                    title={friend.name}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left"
                  >
                    <ImageComponent
                      src={friend.avatar || "/images/user_avatar.ico"}
                      alt={friend.name}
                      className="windows95-active-border size-7 shrink-0"
                    />
                    <span
                      className={cn(
                        "windows95-text truncate text-xs",
                        selectedId === friend.id && "font-bold"
                      )}
                    >
                      {friend.name}
                    </span>
                  </Button>
                  <Button
                    size="icon"
                    className="size-5"
                    hint={t("anilist.compare.open")}
                    onClick={() => compareFriend(friend)}
                  >
                    <ArrowLeftRight className="size-3" />
                  </Button>
                  <Button
                    size="icon"
                    className="size-5"
                    hint={t("anilist.friends.view.lists")}
                    onClick={() => onViewLists(friend)}
                  >
                    <List className="size-3" />
                  </Button>
                  <Button
                    size="icon"
                    className="size-5"
                    hint={t("anilist.friends.remove")}
                    onClick={() => onRemove(friend.id)}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </section>
  );
}

function renderPart2({
  query, setQuery, loadProfile, t, loading, selfUser, setImportOpen, importOpen, addedIds, onAddMany, error, selectedId, view, setView, compareTarget, selectedProfile, selfLists, selfFavourites, setDetailId, selectedFriend, profileError, refreshing, onViewLists, fetchProfile,
}: {
  query: string;
  setQuery: React.Dispatch<React.SetStateAction<string>>;
  loadProfile: (value: string, force?: boolean) => Promise<void>;
  t: ReturnType<typeof useI18n>["t"];
  loading: boolean;
  selfUser: import("@/types/anilist/anilist").AniUser | null;
  setImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  importOpen: boolean;
  addedIds: Set<number>;
  onAddMany: (friends: import("@/types/anilist/anilist").AniFriendMinimal[]) => void;
  error: string | null;
  selectedId: number | null;
  view: import("@/types/anilist/anilist.ui").FriendView;
  setView: React.Dispatch<React.SetStateAction<import("@/types/anilist/anilist.ui").FriendView>>;
  compareTarget: import("@/types/anilist/anilist").AniFriend | null;
  selectedProfile: import("@/types/anilist/anilist").AniUserProfile | undefined;
  selfLists: import("@/types/anilist/anilist").AniListCollection[];
  selfFavourites: import("@/types/anilist/anilist").FavouriteAnime[];
  setDetailId: React.Dispatch<React.SetStateAction<number | null>>;
  selectedFriend: import("@/types/anilist/anilist").AniFriend | undefined;
  profileError: string | null;
  refreshing: boolean;
  onViewLists: (friend: import("@/types/anilist/anilist").AniFriend) => void;
  fetchProfile: (friend: import("@/types/anilist/anilist").AniFriend, force?: boolean) => Promise<void>;
}) {
  return (
    <section className="windows95-border bg-primary flex min-h-0 min-w-0 flex-col gap-2 p-2">
          <div className="flex shrink-0 gap-1">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={enterSubmit(() => loadProfile(query))}
              placeholder={t("anilist.friends.placeholder")}
              className="min-w-0 flex-1"
            />
            <Button onClick={() => loadProfile(query)} disabled={!query.trim()} loading={loading}>
              <UserPlus className="size-3" />
            </Button>
            {selfUser && (
              <Button
                title={t("anilist.friends.import.button")}
                aria-label={t("anilist.friends.import.button")}
                onClick={() => setImportOpen((open) => !open)}
              >
                <Users className="size-3" />
              </Button>
            )}
          </div>
          {importOpen && selfUser && (
            <FollowingImportPanel
              selfId={selfUser.id}
              addedIds={addedIds}
              onAddMany={onAddMany}
              onClose={() => setImportOpen(false)}
            />
          )}
          {error && (
            <div className="windows95-border text-destructive bg-field flex shrink-0 items-start gap-1 p-1 text-xs">
              <X className="mt-0.5 size-3 shrink-0" />
              <span className="windows95-text">{error}</span>
            </div>
          )}
          {selectedId !== null && <ViewTabs view={view} onChange={setView} />}
          <div className="flex min-h-0 flex-1 flex-col">
            {compareTarget ? (
              <ComparePanel
                friend={compareTarget}
                profile={selectedProfile}
                selfUser={selfUser}
                selfLists={selfLists}
                selfFavourites={selfFavourites}
                onAnimeClick={setDetailId}
              />
            ) : (
              <FriendPreview
                friend={selectedFriend}
                profile={selectedProfile}
                profileError={profileError}
                refreshing={refreshing}
                hasSelection={selectedId !== null}
                onViewLists={onViewLists}
                onRefresh={(force) => {
                  if (selectedFriend) ignore(fetchProfile(selectedFriend, force));
                }}
              />
            )}
          </div>
        </section>
  );
}
