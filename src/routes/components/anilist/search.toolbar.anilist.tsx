import { Filter, Search, User } from "lucide-react";
import { memo, useCallback, useMemo } from "react";
import type { ChangeEvent } from "react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { countAnilistFilters, countLocalFilters } from "@/lib/anilist/anilist.filters.utils";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import { AniListMediaMode } from "@/routes/components/anilist/media.mode.anilist";
import type { AniListFilters } from "@/types/anilist/anilist";
import type { SearchField } from "@/types/search/search";

export default memo(AniListSearchToolbar);

function AniListSearchToolbar({
  field,
  global,
  onGlobal,
  onReset,
  onClearSearch,
  filters,
  onFiltersOpen,
  loadingSearch,
}: {
  field: SearchField;
  global: boolean;
  onGlobal: () => void;
  onReset: () => void;
  onClearSearch: () => void;
  filters: AniListFilters;
  onFiltersOpen: () => void;
  loadingSearch: boolean;
}) {
  const { t } = useI18n();
  const activeFilterCount = global ? countAnilistFilters(filters) : countLocalFilters(filters);

  const submitSearch = useCallback<() => void>(() => {
    const completion = field.inlineCompletion;
    const condition =
      completion !== null &&
      field.inputProps.value.trim().toLocaleLowerCase() !== completion.toLocaleLowerCase();

    if (condition && completion !== null) {
      field.recordSuggestionIgnored(completion);
    }

    onGlobal();
  }, [field, onGlobal]);
  const handleKeyDown = useMemo<(event: import("react").KeyboardEvent) => void>(
    () => enterSubmit(submitSearch),
    [submitSearch],
  );
  const handleChange = useCallback<(event: ChangeEvent<HTMLInputElement>) => void>(
    (event: ChangeEvent<HTMLInputElement>) => {
      field.inputProps.onChange(event);

      if (global && !event.target.value.trim()) onClearSearch();
    },
    [field.inputProps, global, onClearSearch],
  );

  const handleClick = useCallback<() => void>(
    () => (global ? onReset() : onGlobal()),
    [global, onReset, onGlobal],
  );

  return (
    <div className="ui-toolbar ui-panel w-full flex-row">
      <InlineAutoInput
        placeholder={t("anilist.route.search.placeholder")}
        data-main-search
        {...field.inputProps}
        className="h-9 font-bold"
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
      <span className="ui-toolbar-separator" aria-hidden />
      <AniListMediaMode />
      <Button
        size="icon"
        hint={t("anilist.route.filters")}
        onClick={onFiltersOpen}
        className="relative"
      >
        <Filter className="size-4" />
        {activeFilterCount > 0 && (
          <span className="bg-secondary text-title-text absolute -top-1 -right-1 flex size-3 items-center justify-center text-xs">
            {activeFilterCount}
          </span>
        )}
      </Button>
      <Button
        size="icon"
        hint={global ? t("anilist.route.back.to.profile") : t("app.search")}
        onClick={handleClick}
        disabled={loadingSearch}
      >
        {global ? <User className="size-4" /> : <Search className="size-4" />}
      </Button>
    </div>
  );
}
