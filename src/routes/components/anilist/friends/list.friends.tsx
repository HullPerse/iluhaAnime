import { cn } from "cn";
import { ArrowLeftRight, List, Trash2, Users } from "lucide-react";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { AniFriend } from "@/types/anilist/anilist";

function FriendsList({
  t,
  friends,
  selectedId,
  selectFriend,
  compareFriend,
  onViewLists,
  onRemove,
}: {
  t: ReturnType<typeof useI18n>["t"];
  friends: AniFriend[];
  selectedId: number | null;
  selectFriend: (friend: AniFriend) => void;
  compareFriend: (friend: AniFriend) => void;
  onViewLists: (friend: AniFriend) => void;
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
                selectedId === friend.id && "bg-surface",
              )}
            >
              <Button
                variant="bare"
                size="none"
                onClick={() => selectFriend(friend)}
                hint={friend.name}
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
                    selectedId === friend.id && "font-bold",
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

export default FriendsList;
