import { useCallback } from "react";
import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { cn } from "cn";

import { useI18n } from "@/hooks/i18n.hook";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { rowMeta } from "@/lib/anilist/franchise.row.utils";
import { availableEpisodes } from "@/lib/anilist/franchise.utils";
import { formatEntryScore } from "@/lib/anilist/anilist.score.utils";
import { listStatusLabels } from "@/config/system/labels.config";
import type { EntryListInfo } from "@/types/anilist/entries";
import type { FranchiseNode } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";

import { FranchisePoster } from "./poster.franchise";
import { FranchiseMeta } from "./meta.franchise";
import { FranchiseProgress } from "./progress.franchise";
import { Button } from "@/components/ui/button.component";

const renderParts = { part1: renderPart1 };
function watchedProgress(progress: number | null, aired: number): number | null {
  return progress != null && aired > 0 ? Math.min(progress, aired) : null;
}

export function FranchiseRow({
  node,
  index,
  entry,
  scoreFormat,
  isCurrent,
  isNext,
  dimmed,
  now,
  rowRef,
  onOpen,
}: {
  node: FranchiseNode;
  index?: number;
  entry: EntryListInfo | undefined;
  scoreFormat?: AnilistScoreFormat | null;
  isCurrent: boolean;
  isNext: boolean;
  dimmed: boolean;
  now: number;
  rowRef?: (element: HTMLButtonElement | null) => void;
  onOpen: (id: number) => void;
}) {
  const { t } = useI18n();
  const statusLabel = entry
    ? t(toLocaleKey(listStatusLabels[entry.list_status] ?? entry.list_status))
    : null;
  const ownScore = scoreFormat ? formatEntryScore(entry?.score, scoreFormat) : null;
  const meta = rowMeta(
    node,
    ownScore ? t("anilist.franchise.my.score", { score: ownScore }) : null,
    t("anilist.details.eps.short"),
  );
  const progress = entry?.progress ?? null;
  const aired = availableEpisodes(node, now);
  const notReleased = node.status === "NOT_YET_RELEASED";
  const shownProgress = watchedProgress(progress, aired);
  const accessible = [
    node.title,
    notReleased ? t("anilist.franchise.not.released") : null,
    statusLabel,
    shownProgress != null ? `${shownProgress}/${aired}` : null,
  ]
    .filter(Boolean)
    .join(". ");

  const handleClick = useCallback<() => void>(() => {
    if (isCurrent) return;
    onOpen(node.id);
  }, [isCurrent, onOpen, node]);

  return (
    <renderParts.part1
      node={node}
      isCurrent={isCurrent}
      onOpen={onOpen}
      rowRef={rowRef}
      accessible={accessible}
      handleClick={handleClick}
      dimmed={dimmed}
      index={index}
      notReleased={notReleased}
      t={t}
      isNext={isNext}
      entry={entry}
      statusLabel={statusLabel}
      meta={meta}
      progress={progress}
      aired={aired}
      shownProgress={shownProgress}
    />
  );
}

function renderPart1({
  node,
  isCurrent,
  onOpen,
  rowRef,
  accessible,
  handleClick,
  dimmed,
  index,
  notReleased,
  t,
  isNext,
  entry,
  statusLabel,
  meta,
  progress,
  aired,
  shownProgress,
}: {
  node: import("@/types/anilist/anilist").FranchiseNode;
  isCurrent: boolean;
  onOpen: (id: number) => void;
  rowRef: ((element: HTMLButtonElement | null) => void) | undefined;
  accessible: string;
  handleClick: () => void;
  dimmed: boolean;
  index: number | undefined;
  notReleased: boolean;
  t: ReturnType<typeof useI18n>["t"];
  isNext: boolean;
  entry: import("@/types/anilist/entries").EntryListInfo | undefined;
  statusLabel: string | null;
  meta: string;
  progress: number | null;
  aired: number;
  shownProgress: number | null;
}) {
  return (
    <AniListMediaMenu
      media={{ ...node, media_type: node.media_type === "MANGA" ? "MANGA" : "ANIME" }}
      onOpen={isCurrent ? undefined : () => onOpen(node.id)}
    >
      <Button
        variant="bare"
        size="none"
        ref={rowRef}
        aria-label={accessible}
        onClick={handleClick}
        className={cn(
          "windows95-text hover:bg-secondary/20 flex w-full items-start gap-2 px-2 py-1 text-left text-xs transition-opacity duration-150",
          isCurrent ? "cursor-default" : "cursor-pointer",
          dimmed && "opacity-30",
        )}
      >
        {index != null ? (
          <span className="text-hint w-4 shrink-0 text-right tabular-nums">{index}</span>
        ) : (
          <span className="w-4 shrink-0" aria-hidden />
        )}
        <FranchisePoster url={node.cover_url} />
        <span className="flex min-w-0 flex-1 flex-col items-start">
          <span className="flex w-full min-w-0 items-center gap-1">
            <span className="min-w-0 truncate">{node.title}</span>
            {notReleased && (
              <span className="windows95-border text-hint shrink-0 px-1 text-xs leading-4">
                {t("anilist.franchise.not.released")}
              </span>
            )}
            {isCurrent && (
              <span className="bg-secondary text-title-text shrink-0 px-1 text-xs leading-4">
                {t("anilist.franchise.current")}
              </span>
            )}
            {isNext && (
              <span className="windows95-border bg-field shrink-0 px-1 text-xs leading-4">
                {t("anilist.franchise.next")}
              </span>
            )}
          </span>
          <FranchiseMeta entry={entry} statusLabel={statusLabel} meta={meta} />
          <FranchiseProgress
            progress={progress}
            aired={aired}
            label={t("anilist.franchise.progress", { done: shownProgress ?? 0, total: aired })}
            episodesShort={t("anilist.details.eps.short")}
          />
        </span>
      </Button>
    </AniListMediaMenu>
  );
}
