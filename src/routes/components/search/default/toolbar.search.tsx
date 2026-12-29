import { Search } from "lucide-react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { useSearchDefaultView } from "@/hooks/search/default/view.hook";
import type { useSearchQuery } from "@/hooks/search/query.hook";
import SearchAuthButtons from "@/routes/components/search/auth.search";

export function SearchDefaultToolbar({
  query,
  view,
}: {
  query: ReturnType<typeof useSearchQuery>;
  view: ReturnType<typeof useSearchDefaultView>;
}) {
  const { t } = useI18n();

  return (
    <section className="ui-toolbar ui-panel w-full flex-row">
      <div className="relative flex flex-1 items-center justify-center gap-1">
        <InlineAutoInput
          placeholder={t("search.find.placeholder")}
          className="h-9 font-bold"
          data-main-search
          {...query.field.inputProps}
          highlightRanges={view.highlightRanges}
        />
      </div>
      <Button
        variant="default"
        size="icon"
        hint={t("search.find.submit")}
        onClick={query.handleSearch}
        disabled={query.sourceOptions.length === 0}
        loading={query.isFetching}
      >
        <Search className="pointer-events-none" />
      </Button>
      <span className="ui-toolbar-separator" aria-hidden />
      <Select
        className="h-9 max-w-30 min-w-30"
        value={query.source}
        onChange={view.handleChangeSource}
        options={query.sourceOptions}
        disabled={query.sourceOptions.length === 0}
      />
      <SearchAuthButtons
        source={query.source}
        rutrackerAuth={query.rutrackerAuth}
        nekobtAuth={query.nekobtAuth}
        eraiAuth={query.eraiAuth}
        onLoginOpen={view.handleSetShowLogin}
        onApiModalOpen={view.handleSetShowApiModal}
        onEraiLoginOpen={view.handleEraiLoginOpen}
        onLogout={query.handleLogout}
        onNekoBtLogout={query.handleNekoBtLogout}
        onEraiLogout={query.handleEraiLogout}
      />
    </section>
  );
}
