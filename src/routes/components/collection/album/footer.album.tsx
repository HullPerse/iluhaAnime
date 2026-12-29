import Pagination from "@/components/shared/pagination.component";
import { setCardsBinderPage } from "@/store/cards.store";
import type { AlbumFooterProps } from "@/types/ui/album";

const handlePageChange: (next: number) => void = (next) => setCardsBinderPage(next - 1);

function AlbumFooter({
  showPagination,
  total,
  page,
  lastPage,
  from,
  to,
  t,
  scrollRef,
  detail,
}: AlbumFooterProps) {
  return (
    <>
      {showPagination && (
        <Pagination
          total={total}
          page={page}
          lastPage={lastPage}
          from={from}
          to={to}
          onPageChange={handlePageChange}
          statusText={t("collection.album.page", { page })}
          scrollRef={scrollRef}
        />
      )}
      {detail}
    </>
  );
}

export default AlbumFooter;
