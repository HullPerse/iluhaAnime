import { createDispatch } from "@hullperse/hp_utils/match";
import { FilterRange } from "@/components/shared/filters/range.filter";
import type {
  MangaCatalogFilters,
  MangaFilterDefinition,
  RangeConfig,
} from "@/types/manga/catalog";

const rangeFor = createDispatch<[year: number], RangeConfig | undefined>()
  .cases({
    year: (year) => ({ min: 1900, max: year, step: 1, from: "yearMin", to: "yearMax" }),
    chapters: () => ({ min: 0, max: 3000, step: 1, from: "chaptersMin", to: "chaptersMax" }),
    rating: () => ({ min: 0, max: 10, step: 0.1, from: "ratingMin", to: "ratingMax" }),
  })
  .default(() => undefined);

export function RangeFilter({
  definition,
  filters,
  onChange,
}: {
  definition: MangaFilterDefinition;
  filters: MangaCatalogFilters;
  onChange: (next: MangaCatalogFilters) => void;
}) {
  const range = rangeFor(definition.key, new Date().getFullYear());

  if (!range) return null;

  return (
    <FilterRange
      title={definition.label}
      min={range.min}
      max={range.max}
      step={range.step}
      value={[filters[range.from] ?? range.min, filters[range.to] ?? range.max]}
      onChange={([low, high]) =>
        onChange({
          ...filters,
          [range.from]: low === range.min ? undefined : low,
          [range.to]: high === range.max ? undefined : high,
        })
      }
    />
  );
}
