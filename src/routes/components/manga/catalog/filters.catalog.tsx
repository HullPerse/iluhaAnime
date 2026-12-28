import { useCallback, useState } from "react";
import { FilterFooter } from "@/components/shared/filters/footer.filter";
import Modal from "@/components/shared/modal.component";
import Section from "@/components/shared/section.component";
import { useI18n } from "@/hooks/i18n.hook";
import { isExclusiveFilterKey } from "@/lib/manga/catalog.filters.utils";
import { MangaContentFilters } from "@/routes/components/manga/catalog/content.filters.catalog";
import type {
  MangaCatalogCaps,
  MangaCatalogFilters,
  MangaFilterDefinition,
} from "@/types/manga/catalog";
import { OptionsFilter } from "@/routes/components/manga/catalog/options.filter.catalog";
import { RangeFilter } from "@/routes/components/manga/catalog/range.filter.catalog";

export function MangaFiltersModal({
  capabilities,
  value,
  randomPending = false,
  onApply,
  onRandom,
  onClose,
}: {
  capabilities: MangaCatalogCaps;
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
      definition.options.length > 0,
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

  const handleReset = useCallback<() => void>(() => {
    onApply({});
    onClose();
  }, [onApply, onClose]);
  const handleApply = useCallback<() => void>(() => {
    onApply(local);
    onClose();
  }, [onApply, local, onClose]);

  return (
    <Modal
      header={t("manga.catalog.filtersTitle")}
      onClose={onClose}
      className="w-xl"
      contentClassName="min-h-0 gap-0 overflow-hidden! p-2"
    >
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        <MangaContentFilters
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
          onReset={handleReset}
          onApply={handleApply}
        />
      </div>
    </Modal>
  );
}
