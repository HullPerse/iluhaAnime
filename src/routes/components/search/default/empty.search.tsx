import { Search, SearchX } from "lucide-react";

import { EmptyState } from "@/components/shared/state/empty.state";
import { useI18n } from "@/hooks/i18n.hook";
import type { useSearchQuery } from "@/hooks/search/query.hook";

export function SearchDefaultEmpty({ query }: { query: ReturnType<typeof useSearchQuery> }) {
  const { t } = useI18n();

  if (!query.data && !query.isLoading && !query.isError) {
    return (
      <EmptyState
        icon={Search}
        title={t("search.empty.title")}
        hint={t("search.empty.hint")}
        framed={false}
      />
    );
  }

  const noResults =
    query.data !== undefined &&
    !query.isLoading &&
    !query.isError &&
    query.displayItems?.length === 0;

  if (noResults) {
    return <EmptyState icon={SearchX} title={t("common.no.results")} framed={false} />;
  }

  return null;
}
