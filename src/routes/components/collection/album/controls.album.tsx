import { ChevronLeft, ChevronRight, RotateCcw, SortAsc, SortDesc } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import type { AlbumControlsProps } from "@/types/ui/album";

import AlbumMenu from "@/routes/components/collection/album/menu.album";

function AlbumControls({
  t,
  handleStepPage,
  sortRowRef,
  sortOptions,
  start,
  end,
  sort,
  onSortDir,
  nextSortDir,
  onSort,
  sortDir,
  handleClick,
  showCardFilters,
  kind,
  kindOptions,
  handleKindChange,
  rarity,
  rarityOptions,
  handleRarityChange,
  variant,
  variantOptions,
  handleVariantChange,
  onReset,
  view,
  infinite,
  onInfinite,
}: AlbumControlsProps) {
  return (
    <section className="windows95-border bg-field flex shrink-0 flex-row items-center gap-2 px-1 py-0.5">
      <div
        className="flex min-w-0 flex-1 items-center gap-1"
        aria-label={t("collection.filters.sort")}
      >
        <Button
          size="icon"
          className="h-6 w-6 shrink-0"
          hint={t("common.previous")}
          onClick={handleStepPage}
        >
          <ChevronLeft className="size-3.5" />
        </Button>
        <div ref={sortRowRef} className="flex min-w-0 flex-1 gap-1 overflow-hidden">
          {sortOptions.slice(start, end).map((option) => {
            const active = option.value === sort;

            return (
              <Button
                key={option.value}
                variant={active ? "outline" : "default"}
                className="h-6 w-33 shrink-0 px-1"
                aria-current={active ? true : undefined}
                onClick={() => {
                  if (active) onSortDir(nextSortDir);
                  else onSort(option.value);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {active &&
                  (sortDir === "desc" ? (
                    <SortDesc className="size-3 shrink-0" />
                  ) : (
                    <SortAsc className="size-3 shrink-0" />
                  ))}
              </Button>
            );
          })}
        </div>
        <Button
          size="icon"
          className="h-6 w-6 shrink-0"
          hint={t("common.next")}
          onClick={handleClick}
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
      <span className="bg-muted ml-auto h-5 w-px" />
      <div className="flex flex-row items-center gap-1">
        {showCardFilters && (
          <>
            <Select
              className="w-24"
              label={t("collection.filters.kind")}
              value={kind ?? "all"}
              options={kindOptions}
              onChange={handleKindChange}
            />
            <Select
              className="w-28"
              label={t("collection.filters.rarity")}
              value={rarity ?? "all"}
              options={rarityOptions}
              onChange={handleRarityChange}
            />
            <Select
              className="w-32"
              label={t("collection.filters.variant")}
              value={variant ?? "all"}
              options={variantOptions}
              onChange={handleVariantChange}
            />
            <Button
              size="icon"
              className="h-6 w-6"
              hint={t("collection.filters.reset")}
              onClick={onReset}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </>
        )}
        <AlbumMenu view={view} infinite={infinite} onInfinite={onInfinite} />
      </div>
    </section>
  );
}

export default AlbumControls;
