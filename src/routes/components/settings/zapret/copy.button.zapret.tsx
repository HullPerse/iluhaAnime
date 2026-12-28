import { Check, Copy } from "lucide-react";
import { useCallback } from "react";
import { Button } from "@/components/ui/button.component";
import { useClipboard } from "@/hooks/clipboard.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";

export function CopyButton({ value }: { value: string }) {
  const { t } = useI18n();
  const { copied, copy } = useClipboard(1500);

  const handleCopy = useCallback<() => Promise<void>>(async () => {
    const error = await copy(value);

    if (error !== null) {
      showError(t("settings.zapret.copy.error"), formatErrorDetail(error));
    }
  }, [value, t, copy]);

  const handleIgnore = useCallback<() => void>(() => {
    ignore(handleCopy());
  }, [handleCopy]);

  return (
    <Button className="h-6 px-2 text-xs" onClick={handleIgnore}>
      {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
      {copied ? t("settings.zapret.copied") : t("settings.zapret.copy")}
    </Button>
  );
}
