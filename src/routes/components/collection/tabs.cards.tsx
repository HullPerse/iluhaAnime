import { cn } from "cn";
import { Hourglass } from "lucide-react";
import { useCell } from "@hullperse/hp_utils/react";

import { Button } from "@/components/ui/button.component";
import { getCardsTabLabel } from "@/config/cards/labels.config";
import { useCardsPacks, useCardsShell } from "@/hooks/cards/queries.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { cardsAtoms, setCardsAlbumMode, setCardsTab } from "@/store/cards.store";
import type { CardsAlbumMode, CardsTab } from "@/types/store/cards";

import GameResetTimer from "@/routes/components/collection/game.reset.timer.cards";

const ALBUM_MODES: readonly {
  value: CardsAlbumMode;
  labelKey: "collection.mode.all" | "collection.mode.collections";
}[] = [
  { value: "all", labelKey: "collection.mode.all" },
  { value: "collections", labelKey: "collection.mode.collections" },
];

const NAV_GROUPS: readonly {
  id: string;
  titleKey: "collection.nav.cards" | "collection.nav.shopGroup";
  tabs: readonly CardsTab[];
}[] = [
  { id: "cards", titleKey: "collection.nav.cards", tabs: ["packs", "game", "album", "gifts"] },
  { id: "shop", titleKey: "collection.nav.shopGroup", tabs: ["shop"] },
];

function countQueuedPacks(packs: ReturnType<typeof useCardsPacks>["data"]) {
  return (packs ?? []).filter((pack) => pack.openedAt === null && pack.contentsState !== "ready")
    .length;
}

function TabsCards() {
  const { t } = useI18n();
  const tab = useCell(cardsAtoms.tab);
  const albumMode = useCell(cardsAtoms.albumMode);
  const shell = useCardsShell();
  const packs = useCardsPacks();
  const totalCards = shell.data?.stats.totalCards;
  const activeGifts = shell.data?.stats.activeGifts;
  const unreadPacks = shell.data?.unread.packs ?? 0;
  const unreadCards = shell.data?.unread.cards ?? 0;
  const queuedPacks = countQueuedPacks(packs.data);

  return (
    <nav className="flex min-h-0 flex-col gap-1">
      {NAV_GROUPS.map((group) => {
        const groupActive = group.tabs.includes(tab);
        const single = group.tabs[0];

        if (group.tabs.length === 1 && single !== undefined) {
          return (
            <div key={group.id} role="tablist" aria-orientation="vertical">
              <Button
                role="tab"
                aria-selected={groupActive}
                aria-current={groupActive ? "page" : undefined}
                className={cn(
                  "flex h-6 w-full justify-start text-xs",
                  groupActive && "bg-secondary text-title-text border-transparent",
                )}
                disabled={groupActive}
                onClick={() => setCardsTab(single)}
              >
                <span className="min-w-0 flex-1 truncate text-left">
                  {t(getCardsTabLabel(single))}
                </span>
              </Button>
            </div>
          );
        }

        return (
          <div key={group.id} className="flex flex-col gap-0.5">
            <Button
              className={cn(
                "flex h-6 w-full justify-start text-xs",
                groupActive && "bg-secondary text-title-text font-bold",
              )}
              disabled={groupActive}
              onClick={() => {
                const first = group.tabs[0];

                if (first !== undefined) setCardsTab(first);
              }}
            >
              <span className="min-w-0 flex-1 truncate text-left">{t(group.titleKey)}</span>
              {group.id === "cards" && totalCards !== undefined && (
                <span
                  data-testid="collection-card-count"
                  className="windows95-text tabular-nums opacity-70"
                  title={t("collection.album.total", { total: totalCards })}
                >
                  {totalCards}
                </span>
              )}
            </Button>
            <div
              role="tablist"
              aria-orientation="vertical"
              className="border-muted ml-2 flex flex-col gap-0.5 border-l pl-1.5"
            >
              {group.tabs.map((value) => {
                const active = value === tab;
                const unreadCount =
                  value === "packs" ? unreadPacks : value === "album" ? unreadCards : 0;

                return (
                  <div key={value} className="flex flex-col gap-0.5">
                    <Button
                      role="tab"
                      aria-selected={active}
                      aria-current={active ? "page" : undefined}
                      aria-label={value === "game" ? t(getCardsTabLabel(value)) : undefined}
                      className={cn(
                        "flex h-6 w-full justify-start text-xs",
                        active && "bg-secondary text-title-text border-transparent",
                      )}
                      disabled={active}
                      onClick={() => setCardsTab(value)}
                    >
                      <span className="min-w-0 flex-1 truncate text-left">
                        {t(getCardsTabLabel(value))}
                      </span>
                      {value === "game" && <GameResetTimer />}
                      {value === "packs" && queuedPacks > 0 && (
                        <span
                          data-testid="collection-pending-packs"
                          className="windows95-text text-hint tabular-nums"
                          title={t("collection.packs.queue", { count: queuedPacks })}
                          aria-label={t("collection.packs.queue", { count: queuedPacks })}
                        >
                          <Hourglass className="size-3 shrink-0" aria-hidden />
                          {queuedPacks}
                        </span>
                      )}
                      {unreadCount > 0 && (
                        <span
                          data-testid={`collection-unread-${value}`}
                          className="cards-tab-unread"
                          aria-label={t("collection.unread", { count: unreadCount })}
                        >
                          [{unreadCount}]
                        </span>
                      )}
                      {value === "gifts" && activeGifts !== undefined && activeGifts > 0 && (
                        <span
                          data-testid="collection-active-gifts"
                          className="windows95-text tabular-nums opacity-70"
                          title={t("collection.gifts.active", { count: activeGifts })}
                          aria-label={t("collection.gifts.active", { count: activeGifts })}
                        >
                          {activeGifts}
                        </span>
                      )}
                    </Button>
                    {value === "album" && active && (
                      <div className="border-muted ml-2 flex flex-col gap-0.5 border-l pl-1.5">
                        {ALBUM_MODES.map((item) => (
                          <Button
                            key={item.value}
                            className={cn(
                              "text-2xs h-5 w-full justify-start px-1",
                              albumMode === item.value &&
                                "bg-secondary text-title-text border-transparent",
                            )}
                            aria-pressed={albumMode === item.value}
                            onClick={() => setCardsAlbumMode(item.value)}
                          >
                            <span className="min-w-0 flex-1 truncate text-left">
                              {t(item.labelKey)}
                            </span>
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

export default TabsCards;
