import type { Dispatch, SetStateAction } from "react";
import { cn } from "cn";

import { Button } from "@/components/ui/button.component";
import { seasonLabels } from "@/config/system/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { AnimeSeason } from "@/types/core/airing";

export function AiringToolbar({
  mode,
  handleSetMode,
  handleClick,
  season,
  statusFilter,
  handleSetStatusFilter,
  statuses,
  setStatusFilter,
}: {
  mode: "list" | "season";
  handleSetMode: () => void;
  handleClick: () => void;
  season: { season: AnimeSeason; year: number };
  statusFilter: string;
  handleSetStatusFilter: () => void;
  statuses: string[];
  setStatusFilter: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useI18n();

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      <Button
        variant={mode === "list" ? "outline" : "default"}
        className="h-5 px-1.5 text-xs"
        aria-pressed={mode === "list"}
        onClick={handleSetMode}
      >
        {t("anilist.airing.mode.list")}
      </Button>
      <Button
        variant={mode === "season" ? "outline" : "default"}
        className="h-5 px-1.5 text-xs"
        aria-pressed={mode === "season"}
        onClick={handleClick}
      >
        {t("anilist.airing.mode.season")}
      </Button>
      {mode === "season" && (
        <span className="windows95-text text-hint text-xs">
          {t(seasonLabels[season.season] ?? "anilist.season.FALL")} {season.year}
        </span>
      )}
      {mode === "list" && (
        <>
          <Button
            className={cn(
              "windows95-text px-1.5 py-0.5 text-xs",
              statusFilter === ""
                ? "windows95-active-border bg-secondary text-title-text"
                : "windows95-border bg-field",
            )}
            variant="ghost"
            onClick={handleSetStatusFilter}
          >
            {t("anilist.filters.any")}
          </Button>
          {statuses.map((status) => (
            <Button
              key={status}
              className={cn(
                "windows95-text px-1.5 py-0.5 text-xs",
                statusFilter === status
                  ? "windows95-active-border bg-secondary text-title-text"
                  : "windows95-border bg-field",
              )}
              variant="ghost"
              onClick={() => setStatusFilter(status)}
            >
              {status}
            </Button>
          ))}
        </>
      )}
    </div>
  );
}
