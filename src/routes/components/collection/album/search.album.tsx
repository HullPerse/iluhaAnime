import { BookOpen, LayoutGrid } from "lucide-react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import type { AlbumSearchProps } from "@/types/ui/album";

function AlbumSearch({
  showCardFilters,
  search,
  t,
  titleSuggestions,
  handleSearch,
  onSearch,
  nextViewLabel,
  handleView,
  nextView,
}: AlbumSearchProps) {
  return (
    showCardFilters && (
      <div className="ui-toolbar ui-panel flex w-full flex-row">
        <InlineAutoInput
          data-main-search
          value={search}
          placeholder={t("collection.search.placeholder")}
          className="h-9 font-bold"
          suggestions={titleSuggestions}
          onChange={handleSearch}
          onSelectSuggestion={onSearch}
        />
        <span className="ui-toolbar-separator" aria-hidden />
        <Button className="h-7 gap-1 px-2 text-xs" onClick={handleView}>
          {nextView === "grid" ? (
            <LayoutGrid className="size-4" aria-hidden />
          ) : (
            <BookOpen className="size-4" aria-hidden />
          )}
          {nextViewLabel}
        </Button>
      </div>
    )
  );
}

export default AlbumSearch;
