import { ErrorState } from "@/components/shared/state/error.state";
import { useI18n } from "@/hooks/i18n.hook";

export function StreamError({
  title,
  message,
  detail,
  onRetry,
}: {
  title?: string;
  message?: string;
  detail?: string;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  const description = [message, detail].filter(Boolean).join("\n");

  return (
    <ErrorState
      title={title ?? t("stream.error.title")}
      message={description || undefined}
      retryLabel={onRetry ? t("stream.retry") : undefined}
      onRetry={onRetry}
    />
  );
}
