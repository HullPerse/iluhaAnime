import { useSearchDefaultView } from "@/hooks/search/default/view.hook";
import { useSearchQuery } from "@/hooks/search/query.hook";

import { SearchCoverProvider } from "@/routes/components/search/cover.provider.search";
import { SearchDefaultContent } from "@/routes/components/search/default/content.search";
import { SearchDefaultModals } from "@/routes/components/search/default/modals.search";
import { SearchDefaultToolbar } from "@/routes/components/search/default/toolbar.search";

function SearchDefault() {
  const query = useSearchQuery();
  const view = useSearchDefaultView(query);

  return (
    <SearchCoverProvider>
      <div className="flex h-full w-full flex-col gap-1">
        <SearchDefaultToolbar query={query} view={view} />
        <SearchDefaultContent query={query} view={view} />
        <SearchDefaultModals query={query} view={view} />
      </div>
    </SearchCoverProvider>
  );
}

export default SearchDefault;
