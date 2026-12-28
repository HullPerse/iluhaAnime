import { FilterRange } from "@/components/shared/filters/range.filter";
import type {
  MangaCatalogFilters,
  MangaFilterDefinition,
  RangeConfig,
} from "@/types/manga/catalog";

function rangeFor(key: string): RangeConfig | undefined {
  switch (key) {
    case "year": {
      return {
        min: 1900,
        max: new Date().getFullYear(),
        step: 1,
        from: "yearMin",
        to: "yearMax",
      };
    }

    case "chapters": {
      return { min: 0, max: 3000, step: 1, from: "chaptersMin", to: "chaptersMax" };
    }

    case "rating": {
      return { min: 0, max: 10, step: 0.1, from: "ratingMin", to: "ratingMax" };
    }

    default: {
      return undefined;
    }
  }
}

export function RangeFilter({
  definition,
  filters,
  onChange,
}: {
  definition: MangaFilterDefinition;
  filters: MangaCatalogFilters;
  onChange: (next: MangaCatalogFilters) => void;
}) {
  const range = rangeFor(definition.key);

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
