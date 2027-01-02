import type { Ref } from "react";
import { cn } from "cn";
import { useEffect, useMemo } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { useSearchQuery } from "@/hooks/search/query.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { buildShadow } from "@/lib/graphics/wallpaper.utils";
import { settingsAtoms } from "@/store/settings.store";

import { SearchCoverProvider } from "@/routes/components/search/cover.provider.search";
import SearchInputOverlays from "@/routes/components/search/modern/overlays.modern";
import SearchInputPanel from "@/routes/components/search/modern/panel.modern";
import SearchTitlebar from "@/routes/components/search/modern/titlebar.modern";

function InputSearch({
  onDockedChange,
  panelRef,
}: {
  onDockedChange?: (docked: boolean) => void;
  panelRef?: Ref<HTMLElement>;
}) {
  const { t } = useI18n();
  const controller = useSearchQuery();
  const searchShadow = useCell(settingsAtoms.searchShadow);
  const docked = controller.data !== undefined || controller.isError;
  const { didYouMean, searchParams, submittedQuery } = controller;
  const highlightRanges = useMemo<{ start: number; end: number }[] | undefined>(
    () =>
      didYouMean && searchParams === submittedQuery
        ? [{ start: 0, end: searchParams.length }]
        : undefined,
    [didYouMean, searchParams, submittedQuery],
  );

  useEffect(() => {
    onDockedChange?.(docked);
  }, [docked, onDockedChange]);

  return (
    <SearchCoverProvider>
      <section
        ref={panelRef}
        className={cn(
          "bg-primary windows95-active-border search-dock-motion absolute left-1/2 z-(--z-panel) flex w-xl -translate-x-1/2 flex-col transition-[top,translate] duration-200 ease-out",
          docked ? "top-2 bottom-2 translate-y-0" : "top-1/2 translate-y-1/2",
        )}
        style={{ boxShadow: buildShadow(searchShadow) }}
      >
        <SearchTitlebar t={t} controller={controller} />
        <SearchInputPanel
          t={t}
          docked={docked}
          highlightRanges={highlightRanges}
          controller={controller}
        />
        <SearchInputOverlays controller={controller} />
      </section>
    </SearchCoverProvider>
  );
}

export default InputSearch;
