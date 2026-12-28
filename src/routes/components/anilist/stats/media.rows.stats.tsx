import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { Inbox } from "lucide-react";

import { EmptyState } from "@/components/shared/state/empty.state";
import ImageComponent from "@/components/ui/image.component";
import { Button } from "@/components/ui/button.component";
import { listStatusLabels } from "@/config/system/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import { getStatusColor } from "@/lib/anilist/entries.utils";
import { formatScore } from "@/lib/anilist/anilist.score.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import type { StatsMediaRow } from "@/types/anilist/anilist.stats";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";

export function MediaRows({
  rows,
  scoreFormat,
  onOpen,
}: {
  rows: StatsMediaRow[];
  scoreFormat: AnilistScoreFormat;
  onOpen: (id: number) => void;
}) {
  const { t } = useI18n();

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title={t("anilist.stats.drill.empty")}
        framed
        className="bg-field h-40 p-2"
      />
    );
  }

  return (
    <div className="windows95-border bg-field max-h-96 min-h-40 overflow-y-auto">
      {rows.map((row) => (
        <AniListMediaMenu key={row.id} media={row} onOpen={() => onOpen(row.id)}>
          <Button
            variant="bare"
            size="none"
            type="button"
            aria-label={row.title}
            data-vim-target="stats-entry"
            className="hover:bg-surface border-t-muted border-l-muted border-r-win-highlight border-b-win-highlight flex w-full cursor-pointer items-center gap-2 border-b px-2 py-1"
            onClick={() => onOpen(row.id)}
          >
            {row.coverUrl && (
              <ImageComponent
                src={row.coverUrl}
                alt=""
                className="windows95-border h-11 w-8 shrink-0"
              />
            )}
            <span className="windows95-font flex-1 truncate text-xs">{row.title}</span>
            <span
              className="inline-block size-3 shrink-0"
              style={{ background: getStatusColor(row.status) }}
              aria-hidden
            />
            <span className="text-hint windows95-font shrink-0 text-xs">
              {t(toLocaleKey(listStatusLabels[row.status] ?? row.status))}
            </span>
            <span className="windows95-font shrink-0 text-xs tabular-nums">
              {formatScore(row.score, scoreFormat)}
            </span>
          </Button>
        </AniListMediaMenu>
      ))}
    </div>
  );
}
