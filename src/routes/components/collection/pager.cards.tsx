import { Button } from "@/components/ui/button.component";
import type { useI18n } from "@/hooks/i18n.hook";

function CollectionPageNav({
  pageCount,
  currentPage,
  onGoToPage,
  t,
}: {
  pageCount: number;
  currentPage: number;
  onGoToPage: (index: number) => void;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    pageCount > 1 && (
      <div className="mt-2 flex items-center justify-center gap-2">
        <Button
          className="h-6 px-2 text-xs"
          disabled={currentPage === 0}
          onClick={() => onGoToPage(currentPage - 1)}
        >
          {t("collection.collection.prev")}
        </Button>
        <span className="windows95-text tabular-nums">
          {currentPage + 1} / {pageCount}
        </span>
        <Button
          className="h-6 px-2 text-xs"
          disabled={currentPage >= pageCount - 1}
          onClick={() => onGoToPage(currentPage + 1)}
        >
          {t("collection.collection.next")}
        </Button>
      </div>
    )
  );
}

export default CollectionPageNav;
