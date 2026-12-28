import { useCallback } from "react";

import { ErrorState } from "@/components/shared/state/error.state";
import { QueryMessage } from "@/components/shared/query/message.query";
import { useI18n } from "@/hooks/i18n.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { QueryContentProps } from "@/types/core/ui";

export function QueryContent<T>({
  query,
  loadingText,
  messageClassName,
  children,
}: QueryContentProps<T>) {
  const { t } = useI18n();
  const { data, isPending, error, refetch } = query;
  const handleRetry = useCallback<() => void>(() => {
    ignore(refetch());
  }, [refetch]);

  if (isPending) {
    return <QueryMessage kind="loading" text={loadingText} className={messageClassName} />;
  }

  if (data === undefined) {
    return (
      <ErrorState
        framed={false}
        className={messageClassName}
        title={t("common.error")}
        message={error?.message}
        retryLabel={t("common.retry")}
        onRetry={handleRetry}
      />
    );
  }

  return children(data);
}
