import { FilterOptionGrid } from "@/components/shared/filters/options.filter";
import { FilterSection } from "@/components/shared/filters/section.filter";
import { useI18n } from "@/hooks/i18n.hook";
import type { MangaCatalogFilters, MangaFilterDefinition } from "@/types/manga/catalog";

function values(filters: MangaCatalogFilters, key: string): string[] {
  if (!isKeyOf(key, filters)) return [];
  const value = filters[key];

  return isArrayOf(value, isString) ? value : [];
}

export function OptionsFilter({
  definition,
  filters,
  onChange,
}: {
  definition: MangaFilterDefinition;
  filters: MangaCatalogFilters;
  onChange: (next: MangaCatalogFilters) => void;
}) {
  const { t } = useI18n();
  const selected = values(filters, definition.key);
  const multiple = definition.kind !== "select";
  const options = multiple
    ? definition.options
    : [{ id: "", label: t("common.filters.any") }, ...definition.options];

  if (definition.options.length === 0) return null;

  return (
    <FilterSection title={definition.label}>
      <FilterOptionGrid
        multiple={multiple}
        options={options}
        selected={multiple ? selected : selected.slice(0, 1)}
        onToggle={(id) => {
          if (!multiple) {
            onChange({ ...filters, [definition.key]: id ? [id] : [] });

            return;
          }

          const next = selected.includes(id)
            ? selected.filter((item) => item !== id)
            : [...selected, id];

          onChange({ ...filters, [definition.key]: next });
        }}
      />
    </FilterSection>
  );
}
import { isArrayOf, isKeyOf, isString } from "@hullperse/hp_utils/is";
