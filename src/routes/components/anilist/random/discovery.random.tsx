import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { ChevronLeft, ChevronRight, Dices, Star } from "lucide-react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import { formatLabels, listStatusLabels, statusLabels } from "@/config/system/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useThemeComponents } from "@/hooks/theme.components.hook";
import { getStatusColor } from "@/lib/anilist/entries.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import type { DiscoveryCardProps } from "@/types/core/discovery.random";

import { Poster } from "./discovery/poster.discovery";

const renderParts = { part1: renderPart1 };
function discoveryChips(
  media: DiscoveryCardProps["item"]["media"],
  t: ReturnType<typeof useI18n>["t"],
) {
  const chips: string[] = [];

  if (media.format) {
    chips.push(t(toLocaleKey(formatLabels[media.format] ?? media.format)));
  }

  if (media.season_year != null) chips.push(String(media.season_year));

  if (media.episodes != null) chips.push(`${media.episodes} ${t("anilist.details.eps.short")}`);

  return chips;
}

export function DiscoveryCard({ item, nav }: DiscoveryCardProps) {
  const { t } = useI18n();
  const { media, entry } = item;
  const { index, total, canPrev, busy, onPrev, onNext, onReroll, onDetails } = nav;
  const { cardMeta } = useThemeComponents();
  const shortMeta = cardMeta === "short";
  const chips = discoveryChips(media, t);

  return (
    <renderParts.part1
      media={media}
      busy={busy}
      onDetails={onDetails}
      t={t}
      shortMeta={shortMeta}
      chips={chips}
      entry={entry}
      canPrev={canPrev}
      onPrev={onPrev}
      onReroll={onReroll}
      onNext={onNext}
      index={index}
      total={total}
    />
  );
}

function renderPart1({
  media,
  busy,
  onDetails,
  t,
  shortMeta,
  chips,
  entry,
  canPrev,
  onPrev,
  onReroll,
  onNext,
  index,
  total,
}: {
  media: import("@/types/anilist/anilist").AniMedia;
  busy: boolean;
  onDetails: (id: number) => void;
  t: ReturnType<typeof useI18n>["t"];
  shortMeta: boolean;
  chips: string[];
  entry: import("@/types/anilist/entries").EntryListInfo | undefined;
  canPrev: boolean;
  onPrev: () => void;
  onReroll: () => void;
  onNext: () => void;
  index: number;
  total: number;
}) {
  return (
    <AniListMediaMenu media={media} onOpen={busy ? undefined : () => onDetails(media.id)}>
      <section className="flex w-full flex-row gap-2">
        <div className="windows95-border bg-field shrink-0 self-start">
          <Poster media={media} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3
            className="windows95-text text-text line-clamp-2 leading-tight font-bold"
            title={media.title}
          >
            {media.title}
          </h3>
          <div className="flex flex-wrap items-center gap-1">
            {media.score != null && (
              <span className="windows95-text bg-secondary text-title-text flex flex-row items-center gap-1 px-1 font-bold">
                <Star className="size-3 fill-white" aria-hidden /> {media.score}
              </span>
            )}
            <span className="windows95-text text-xs">
              {t(toLocaleKey(statusLabels[media.status] ?? media.status))}
            </span>
          </div>
          {!shortMeta && chips.length > 0 && (
            <div className="flex flex-row flex-wrap gap-1">
              {chips.map((chip) => (
                <span
                  key={chip}
                  className="windows95-font windows95-border text-text bg-field px-1 text-xs"
                >
                  {chip}
                </span>
              ))}
            </div>
          )}
          {!shortMeta && media.description && (
            <p className="windows95-text text-text line-clamp-4 text-xs leading-relaxed">
              {media.description}
            </p>
          )}
          {entry && (
            <div className="flex flex-row items-center gap-1">
              <span
                className="windows95-border shrink-0"
                style={{
                  display: "inline-block",
                  width: 10,
                  height: 10,
                  backgroundColor: getStatusColor(entry.list_status),
                }}
                title={t(toLocaleKey(listStatusLabels[entry.list_status] ?? entry.list_status))}
              />
              <span className="windows95-text text-xs font-bold">
                {t(toLocaleKey(listStatusLabels[entry.list_status] ?? entry.list_status))}
              </span>
              {entry.progress != null && media.episodes != null && (
                <>
                  <ProgressBar
                    value={entry.progress}
                    max={media.episodes}
                    className="h-3.5 w-20"
                    slots
                  />
                  <span className="windows95-text text-xs">
                    {entry.progress}/{media.episodes}
                  </span>
                </>
              )}
              {entry.progress != null && media.episodes == null && (
                <span className="bg-secondary text-title-text px-1 text-xs">{entry.progress}</span>
              )}
            </div>
          )}
          <div className="mt-auto flex flex-row items-center gap-1 pt-1">
            <Button
              size="icon"
              disabled={!canPrev || busy}
              onClick={onPrev}
              hint={t("anilist.random.prev")}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              size="icon"
              disabled={busy}
              onClick={onReroll}
              hint={t("anilist.random.reroll")}
            >
              <Dices className="size-4" />
            </Button>
            <Button size="icon" disabled={busy} onClick={onNext} hint={t("anilist.random.next")}>
              <ChevronRight className="size-4" />
            </Button>
            {busy && <SmallLoader size={4} />}
            <span className="windows95-text text-text ml-auto text-xs">
              {t("anilist.random.counter", { n: index + 1, total })}
            </span>
            <Button disabled={busy} onClick={() => onDetails(media.id)}>
              {t("anilist.random.details")}
            </Button>
          </div>
        </div>
      </section>
    </AniListMediaMenu>
  );
}
