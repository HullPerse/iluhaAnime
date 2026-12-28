import { useI18n } from "@/hooks/i18n.hook";
import { ErrorState } from "@/components/shared/state/error.state";
import { StatePanel } from "@/components/shared/state/panel.state";
import { CatalogLoadingGrid } from "@/routes/components/manga/catalog/loading.grid.catalog";

export function MangaCatalogStates({
  pending,
  failed,
  enabledCount,
  hasSource,
  onRetry,
}: {
  pending: boolean;
  failed: boolean;
  enabledCount: number;
  hasSource: boolean;
  onRetry: () => void;
}) {
  const { t } = useI18n();

  if (pending) return <CatalogLoadingGrid />;

  if (failed) {
    return (
      <ErrorState
        title={t("manga.sources.loadFailed")}
        retryLabel={t("manga.search.retry")}
        onRetry={onRetry}
      />
    );
  }

  if (enabledCount === 0) return <StatePanel title={t("manga.sources.none")} />;

  if (!hasSource) return <CatalogLoadingGrid />;

  return null;
}
