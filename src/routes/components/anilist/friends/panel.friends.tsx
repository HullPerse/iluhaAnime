import { UserPlus, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { AniFriend, AniUserProfile } from "@/types/anilist/anilist";
import { ViewTabs } from "@/routes/components/anilist/friends/view.tabs.friends";
import { ComparePanel } from "@/routes/components/anilist/friends/compare.panel.friends";
import { FriendPreview } from "@/routes/components/anilist/friends/friend.preview.friends";
import { FollowingImportPanel } from "@/routes/components/anilist/friends/following.import.panel.friends";
import type { AniUser } from "@/types/anilist/anilist";
import type { AniFriendMinimal } from "@/types/anilist/anilist";
import type { AniListCollection } from "@/types/anilist/anilist";
import type { FavouriteAnime } from "@/types/anilist/anilist";

function FriendsPanel({
  query,
  setQuery,
  loadProfile,
  t,
  loading,
  selfUser,
  setImportOpen,
  importOpen,
  addedIds,
  onAddMany,
  error,
  selectedId,
  view,
  setView,
  compareTarget,
  selectedProfile,
  selfLists,
  selfFavourites,
  setDetailId,
  selectedFriend,
  profileError,
  refreshing,
  onViewLists,
  fetchProfile,
}: {
  query: string;
  setQuery: React.Dispatch<React.SetStateAction<string>>;
  loadProfile: (value: string, force?: boolean) => Promise<void>;
  t: ReturnType<typeof useI18n>["t"];
  loading: boolean;
  selfUser: AniUser | null;
  setImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  importOpen: boolean;
  addedIds: Set<number>;
  onAddMany: (friends: AniFriendMinimal[]) => void;
  error: string | null;
  selectedId: number | null;
  view: import("@/types/anilist/ui").FriendView;
  setView: React.Dispatch<React.SetStateAction<import("@/types/anilist/ui").FriendView>>;
  compareTarget: AniFriend | null;
  selectedProfile: AniUserProfile | undefined;
  selfLists: AniListCollection[];
  selfFavourites: FavouriteAnime[];
  setDetailId: React.Dispatch<React.SetStateAction<number | null>>;
  selectedFriend: AniFriend | undefined;
  profileError: string | null;
  refreshing: boolean;
  onViewLists: (friend: AniFriend) => void;
  fetchProfile: (friend: AniFriend, force?: boolean) => Promise<void>;
}) {
  return (
    <section className="windows95-border bg-primary flex min-h-0 min-w-0 flex-col gap-2 p-2">
      <div className="flex shrink-0 gap-1">
        <Input
          value={query}
          aria-label={t("anilist.friends.placeholder")}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={enterSubmit(() => loadProfile(query))}
          placeholder={t("anilist.friends.placeholder")}
          className="min-w-0 flex-1"
        />
        <Button
          hint={t("anilist.friends.add")}
          onClick={() => loadProfile(query)}
          disabled={!query.trim()}
          loading={loading}
        >
          <UserPlus className="size-3" aria-hidden />
        </Button>
        {selfUser && (
          <Button
            hint={t("anilist.friends.import.button")}
            onClick={() => setImportOpen((open) => !open)}
          >
            <Users className="size-3" aria-hidden />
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

export default FriendsPanel;
