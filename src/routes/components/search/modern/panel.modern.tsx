import { cn } from "cn";
import { Filter, Search } from "lucide-react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { SearchQueryController } from "@/types/search/search";

import ModernResults from "@/routes/components/search/modern/results.modern";

function SearchInputPanel({
  t,
  docked,
  highlightRanges,
  controller,
}: {
  t: ReturnType<typeof useI18n>["t"];
  docked: boolean;
  highlightRanges: { start: number; end: number }[] | undefined;
  controller: SearchQueryController;
}) {
  return (
    <section className="windows95-active-border bg-primary flex min-h-0 w-full flex-1 flex-col gap-2 p-1">
      <div className="relative flex items-center justify-center gap-1">
        <InlineAutoInput
          placeholder={t("search.find.placeholder")}
          className="h-9 font-bold"
          placement={docked ? "below" : "above"}
          data-main-search
          {...controller.field.inputProps}
          highlightRanges={highlightRanges}
        />
      </div>
      <div className="flex w-full flex-row items-center justify-between gap-1">
        <section className="flex min-w-0 flex-row items-center gap-1">
          <Button
            variant="default"
            size="icon"
            className="relative"
            hint={t("search.filters.title")}
            onClick={() => controller.setShowFilters(true)}
          >
            <Filter className="pointer-events-none" />
            {controller.activeFilterCount > 0 && (
              <span className="bg-secondary text-title-text absolute -top-1 -right-1 flex min-h-4 min-w-4 items-center justify-center px-0.5 text-xs leading-none">
                {controller.activeFilterCount}
              </span>
            )}
          </Button>
          <Select
            className="h-9 max-w-30 min-w-30"
            value={controller.source}
            onChange={(value) => controller.changeSource(value)}
            options={controller.sourceOptions}
            disabled={controller.sourceOptions.length === 0}
          />
        </section>
        <section className="flex shrink-0 flex-row items-center gap-1">
          <Button
            variant="default"
            size="icon"
            hint={t("search.find.submit")}
            onClick={controller.handleSearch}
            disabled={controller.sourceOptions.length === 0 || !controller.field.deferredQuery}
            loading={controller.isFetching}
          >
            <Search className="pointer-events-none" />
          </Button>
        </section>
      </div>
      <div
        className={cn(
          "search-dock-motion grid min-h-0 flex-1 transition-[grid-template-rows,opacity] duration-200 ease-out",
          docked ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="flex min-h-0 flex-col gap-1 overflow-hidden">
          <ModernResults controller={controller} />
        </div>
      </div>
    </section>
  );
}

export default SearchInputPanel;
