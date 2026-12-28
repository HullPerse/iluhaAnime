import { cn } from "cn";

import { useI18n } from "@/hooks/i18n.hook";
import type { QueryMessageProps } from "@/types/core/ui";

export function QueryMessage({ kind, text, className }: QueryMessageProps) {
  const { t } = useI18n();
  const isError = kind === "error";

  return (
    <p
      role={isError ? "alert" : "status"}
      className={cn(
        "windows95-text p-3 text-center text-sm",
        isError ? "text-destructive" : "text-hint",
        className,
      )}
    >
      {text ?? (isError ? t("common.error") : t("common.loading"))}
    </p>
  );
}
