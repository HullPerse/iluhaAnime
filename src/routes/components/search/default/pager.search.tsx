import { useCallback } from "react";
import Pagination from "@/components/shared/pagination.component";
import { useI18n } from "@/hooks/i18n.hook";

function SearchPager({
  page,
  pageFull,
  isLoading,
  shown,
  resultsPerPage,
  onPageChange,
}: {
  page: number;
  pageFull: boolean;
  isLoading: boolean;
  shown: number;
  resultsPerPage: number;
  onPageChange: (page: number) => void;
}) {
  const { t } = useI18n();
  const lastPage = pageFull ? page + 1 : page;
  const from = (page - 1) * resultsPerPage + 1;
  const to = from + Math.max(shown, 1) - 1;

  const handlePageChange = useCallback<(next: number) => void>(
    (next) => {
      if (!isLoading) onPageChange(next);
    },
    [isLoading, onPageChange],
  );

  return (
    <Pagination
      total={0}
      page={page}
      lastPage={lastPage}
      from={from}
      to={to}
      statusText={t("search.page", { page })}
      onPageChange={handlePageChange}
    />
  );
}

export default SearchPager;
