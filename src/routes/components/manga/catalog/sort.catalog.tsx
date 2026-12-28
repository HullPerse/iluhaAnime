import { useCallback } from "react";
import { ChevronLeft, ChevronRight, Dices, RotateCw, SortAsc, SortDesc } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { usePagedRow } from "@/hooks/paged.row.hook";
import type { MangaCatalogCaps } from "@/types/manga/catalog";

const DEFAULT_DIR: Record<string, "asc" | "desc"> = {
  name: "asc",
  rus_name: "asc",
};

export function MangaCatalogSortBar({
  capabilities,
  sortBy,
  sortType,
  isFetching,
  randomPending,
  randomEnabled,
  onChange,
  onRandom,
  onRefetch,
}: {
  capabilities: MangaCatalogCaps;
  sortBy: string;
  sortType: "asc" | "desc";
  isFetching: boolean;
  randomPending: boolean;
  randomEnabled: boolean;
  onChange: (sortBy: string, sortType: "asc" | "desc") => void;
  onRandom: () => void;
  onRefetch: () => void;
}) {
  const { t } = useI18n();
  const showSort = capabilities.sorts.length > 0;
  const current = sortBy || capabilities.sorts[0]?.id || "";
  const activeIndex = capabilities.sorts.findIndex((sort) => sort.id === current);
  const { rowRef, start, end, stepPage } = usePagedRow(
    capabilities.sorts.length,
    Math.max(0, activeIndex),
  );
  const pick = (id: string) => {
    if (id === current) {
      if (capabilities.sortTypes.length > 0) onChange(id, sortType === "asc" ? "desc" : "asc");

      return;
    }

    onChange(id, DEFAULT_DIR[id] ?? "desc");
  };

  const handleStepPage = useCallback<() => void>(() => stepPage(-1), [stepPage]);
  const handleClick = useCallback<() => void>(() => stepPage(1), [stepPage]);

  return (
    <section
      className="windows95-border bg-field flex shrink-0 flex-row items-center gap-2 px-1 py-0.5"
      aria-label={t("manga.catalog.sort")}
    >
      {showSort && (
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Button
            size="icon"
            className="h-6 w-6 shrink-0"
            hint={t("common.previous")}
            disabled={start === 0 && end >= capabilities.sorts.length}
            onClick={handleStepPage}
          >
            <ChevronLeft className="size-3.5" />
          </Button>
          <div ref={rowRef} className="flex min-w-0 flex-1 gap-1 overflow-hidden">
            {capabilities.sorts.slice(start, end).map((sort) => (
              <Button
                key={sort.id}
                variant={sort.id === current ? "outline" : "default"}
                className="h-6 w-33 max-w-full shrink-0 px-1"
                aria-current={sort.id === current ? true : undefined}
                onClick={() => pick(sort.id)}
              >
                <span className="min-w-0 flex-1 truncate">{sort.label}</span>
                {sort.id === current &&
                  capabilities.sortTypes.length > 0 &&
                  (sortType === "desc" ? (
                    <SortDesc className="size-3 shrink-0" />
                  ) : (
                    <SortAsc className="size-3 shrink-0" />
                  ))}
              </Button>
            ))}
          </div>
          <Button
            size="icon"
            className="h-6 w-6 shrink-0"
            hint={t("common.next")}
            disabled={start === 0 && end >= capabilities.sorts.length}
            onClick={handleClick}
          >
            <ChevronRight className="size-3.5" />
          </Button>
        </div>
      )}
      {showSort && <span className="ui-toolbar-separator" aria-hidden />}
      {randomEnabled && (
        <Button
          size="icon"
          className="h-6 w-6 shrink-0"
          hint={t("common.filters.random")}
          aria-label={t("common.filters.random")}
          loading={randomPending}
          onClick={onRandom}
        >
          <Dices className="size-3.5" />
        </Button>
      )}
      <Button
        size="icon"
        className="h-6 w-6 shrink-0"
        hint={t("manga.catalog.refresh")}
        aria-label={t("manga.catalog.refresh")}
        loading={isFetching}
        onClick={onRefetch}
      >
        <RotateCw className="size-3.5" />
      </Button>
    </section>
  );
}
