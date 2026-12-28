import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { PosterTile } from "@/components/shared/poster.tile.component";
import Section from "@/components/shared/section.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { CreditItem } from "@/types/core/credit.section.detail";

export function CreditSection({
  header,
  items,
  media = false,
  emptyLabel,
  hasNextPage = false,
  isFetchingNextPage = false,
  onShowMore,
  onSelect,
}: {
  header: string;
  items: CreditItem[];
  media?: boolean;
  emptyLabel?: string;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onShowMore?: () => void;
  onSelect: (item: CreditItem) => void;
}) {
  const { t } = useI18n();
  const empty = items.length === 0 && emptyLabel !== undefined;

  return (
    <Section header={header} className="bg-field flex flex-col gap-1">
      {empty ? (
        <span className="windows95-text text-hint text-xs">{emptyLabel}</span>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {items.map((item) => {
              const tile = (
                <PosterTile
                  key={item.id}
                  size="lg"
                  src={item.image}
                  label={item.label}
                  alt={item.label}
                  sublabel={item.sublabel}
                  favourite={item.favourite ?? false}
                  onSelect={() => onSelect(item)}
                />
              );

              return media ? (
                <AniListMediaMenu
                  key={item.id}
                  media={{ id: item.id, title: item.label, media_type: "ANIME" }}
                  onOpen={() => onSelect(item)}
                >
                  {tile}
                </AniListMediaMenu>
              ) : (
                tile
              );
            })}
          </div>
          {hasNextPage && (
            <Button
              className="windows95-text self-start px-1 py-0.5 text-xs"
              disabled={isFetchingNextPage}
              onClick={onShowMore}
            >
              {t("anilist.characters.show.more")}
            </Button>
          )}
        </>
      )}
    </Section>
  );
}
