import type { QueryObserverResult } from "@tanstack/react-query";
import type { StreamConstants } from "@/types/player/stream";
import { Button } from "@/components/ui/button.component";
import { isAdultAgeRating } from "@/config/player/stream.filters.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useStreamConstants } from "@/hooks/stream/catalog.hook";
import type { StreamCatalogFilters } from "@/types/player/stream";
import { GenrePicker } from "@/routes/components/stream/filters/genre.filters";
import { OptionChips } from "@/routes/components/stream/filters/options.filters";
import { ToggleChip } from "@/routes/components/stream/filters/chip.filters";

function FilterFields({
  filtersLoading,
  t,
  filtersFailed,
  constants,
  handleRefetch,
  data,
  local,
  handleToggleId,
  handleToggle,
  setLocal,
  selectedAgeRatings,
  toggleId,
}: {
  filtersLoading: boolean;
  t: ReturnType<typeof useI18n>["t"];
  filtersFailed: boolean;
  constants: ReturnType<typeof useStreamConstants>;
  handleRefetch: () => Promise<QueryObserverResult<StreamConstants, Error>>;
  data: StreamConstants | undefined;
  local: StreamCatalogFilters;
  handleToggleId: (id: number) => void;
  handleToggle: (id: number) => void;
  setLocal: React.Dispatch<React.SetStateAction<StreamCatalogFilters>>;
  selectedAgeRatings: Set<number>;
  toggleId: (key: "ageRatings" | "statuses" | "types", id: number) => void;
}) {
  return (
    <>
      {filtersLoading && (
        <p className="text-hint windows95-text text-xs">{t("stream.filters.loading")}</p>
      )}
      {filtersFailed && constants.error && (
        <div className="flex items-center gap-2">
          <p className="text-destructive windows95-text min-w-0 flex-1 text-xs">
            {constants.error.message}
          </p>
          <Button className="h-6 px-2 text-xs" onClick={handleRefetch}>
            {t("stream.retry")}
          </Button>
        </div>
      )}

      {data && (
        <>
          <p className="windows95-text text-text text-xs font-bold">{t("stream.filters.types")}</p>
          <OptionChips options={data.types} selected={local.types} onToggle={handleToggleId} />

          <p className="windows95-text text-text mt-1 text-xs font-bold">
            {t("stream.filters.statuses")}
          </p>
          <OptionChips options={data.statuses} selected={local.statuses} onToggle={handleToggle} />

          <p className="windows95-text text-text mt-1 text-xs font-bold">
            {t("stream.filters.genres")}
          </p>
          <GenrePicker constants={data} filters={local} onChange={setLocal} />
        </>
      )}

      <p className="windows95-text text-text mt-1 text-xs font-bold">{t("stream.filters.age")}</p>
      {data && (
        <div className="flex flex-wrap gap-1">
          {data.ageRatings
            .filter((option) => local.adult || !isAdultAgeRating(option.id))
            .map((option) => (
              <ToggleChip
                key={option.id}
                active={selectedAgeRatings.has(option.id)}
                danger={isAdultAgeRating(option.id)}
                label={option.label}
                onToggle={() => toggleId("ageRatings", option.id)}
              />
            ))}
        </div>
      )}

      <p className="windows95-text text-text mt-1 text-xs font-bold">{t("stream.filters.year")}</p>
    </>
  );
}

export default FilterFields;
