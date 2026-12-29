import type { SortKey } from "@/types/search/search";
import { useCallback } from "react";
import { Filter, SortAsc, SortDesc } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { SearchFiltersProps as Props } from "@/types/search/search";

function SearchFiltersBar({
  sort,
  direction,
  activeFilterCount,
  onSortChange,
  onDirectionChange,
  onOpenFilters,
}: Props) {
  const { t } = useI18n();

  const handleSortChange = useCallback<(v: SortKey) => void>(
    (v) => onSortChange(v),
    [onSortChange],
  );

  return (
    <section className="flex w-full flex-row items-center gap-2">
      <div className="flex items-center gap-1">
        <span className="text-text windows95-text">{t("search.sort.by")}</span>
        <Select
          className="w-30"
          value={sort}
          onChange={handleSortChange}
          options={[
            { value: "relevance", label: t("search.sort.relevance") },
            { value: "seeders", label: t("search.sort.seeders") },
            { value: "leechers", label: t("search.sort.leechers") },
            { value: "size", label: t("search.sort.size") },
          ]}
        />
        <Button
          size="icon"
          className="size-5.5"
          hint={direction === "desc" ? t("search.sort.desc") : t("search.sort.asc")}
          onClick={onDirectionChange}
        >
          {direction === "desc" ? <SortDesc className="size-3" /> : <SortAsc className="size-3" />}
        </Button>
      </div>

      <Button
        size="icon"
        className="relative size-5.5"
        hint={t("search.filters.title")}
        onClick={onOpenFilters}
      >
        <Filter className="size-3" />
        {activeFilterCount > 0 && (
          <span className="bg-secondary text-title-text absolute -top-1 -right-1 flex min-h-4 min-w-4 items-center justify-center px-0.5 text-xs leading-none">
            {activeFilterCount}
          </span>
        )}
      </Button>
    </section>
  );
}

export default SearchFiltersBar;
