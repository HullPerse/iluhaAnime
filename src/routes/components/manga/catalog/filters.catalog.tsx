import { useState } from "react";

import { FilterFooter } from "@/components/shared/filters/footer.filter";
import { FilterOptionGrid } from "@/components/shared/filters/options.filter";
import { FilterRange } from "@/components/shared/filters/range.filter";
import { FilterSection } from "@/components/shared/filters/section.filter";
import Modal from "@/components/shared/modal.component";
import Section from "@/components/shared/section.component";
import { useI18n } from "@/hooks/i18n.hook";
import { isExclusiveFilterKey } from "@/lib/manga/catalogFilters.utils";
import { MangaCatalogContentFilters } from "@/routes/components/manga/catalog/contentFilters.catalog";
import type {
  MangaCatalogCapabilities,
  MangaCatalogFilters,
  MangaFilterDefinition,
} from "@/types/manga/catalog";

type NumericFilterKey =
  | "yearMin"
  | "yearMax"
  | "chaptersMin"
  | "chaptersMax"
  | "ratingMin"
  | "ratingMax";

type RangeConfig = {
  min: number;
  max: number;
  step: number;
  from: NumericFilterKey;
  to: NumericFilterKey;
};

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

function values(filters: MangaCatalogFilters, key: string): string[] {
  const value = filters[key as keyof MangaCatalogFilters];

  return Array.isArray(value) ? value : [];
}

function OptionsFilter({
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
            onChange({ ...filters, [definition.key]: id ? [id] : [] } as MangaCatalogFilters);

            return;
          }

          const next = selected.includes(id)
            ? selected.filter((item) => item !== id)
            : [...selected, id];

          onChange({ ...filters, [definition.key]: next } as MangaCatalogFilters);
        }}
      />
    </FilterSection>
  );
}

function RangeFilter({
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

export function MangaCatalogFiltersModal({
  capabilities,
  value,
  randomPending = false,
  onApply,
  onRandom,
  onClose,
}: {
  capabilities: MangaCatalogCapabilities;
  value: MangaCatalogFilters;
  randomPending?: boolean;
  onApply: (filters: MangaCatalogFilters) => void;
  onRandom?: (filters: MangaCatalogFilters) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [local, setLocal] = useState<MangaCatalogFilters>(() => ({ ...value }));
  const optionFilters = capabilities.filters.filter(
    (definition) =>
      definition.kind !== "range" &&
      !isExclusiveFilterKey(definition.key) &&
      definition.options.length > 0
  );
  const isExtra = ({ key }: MangaFilterDefinition) => key === "countries" || key === "formats";
  const basicFilters = optionFilters.filter((definition) => !isExtra(definition));
  const extraFilters = optionFilters.filter(isExtra);
  const rangeFilters = capabilities.filters.filter((definition) => definition.kind === "range");
  const renderOptions = (definitions: MangaFilterDefinition[]) => (
    <div className="grid gap-2 md:grid-cols-2">
      {definitions.map((definition) => (
        <OptionsFilter
          key={definition.key}
          definition={definition}
          filters={local}
          onChange={setLocal}
        />
      ))}
    </div>
  );

  return (
    <Modal
      header={t("manga.catalog.filtersTitle")}
      onClose={onClose}
      className="w-xl"
      contentClassName="min-h-0 gap-0 overflow-hidden! p-2"
    >
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        <MangaCatalogContentFilters
          definitions={capabilities.filters}
          filters={local}
          onChange={setLocal}
        />
        {basicFilters.length > 0 && renderOptions(basicFilters)}
        {(extraFilters.length > 0 || rangeFilters.length > 0) && (
          <Section header={t("manga.catalog.filtersMore")} className="grid gap-2">
            {extraFilters.length > 0 && renderOptions(extraFilters)}
            {rangeFilters.map((definition) => (
              <RangeFilter
                key={definition.key}
                definition={definition}
                filters={local}
                onChange={setLocal}
              />
            ))}
          </Section>
        )}
      </div>
      <div className="shrink-0">
        <FilterFooter
          randomPending={randomPending}
          onRandom={capabilities.supportsRandom && onRandom ? () => onRandom(local) : undefined}
          onReset={() => {
            onApply({});
            onClose();
          }}
          onApply={() => {
            onApply(local);
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}
