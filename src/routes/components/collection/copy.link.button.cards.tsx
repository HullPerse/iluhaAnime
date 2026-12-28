import { Check, Copy } from "lucide-react";
import { useCallback } from "react";

import { Button } from "@/components/ui/button.component";
import { useClipboard } from "@/hooks/clipboard.hook";
import { useI18n } from "@/hooks/i18n.hook";

function CopyLinkButton({
  value,
  disabled = false,
  className = "size-6 shrink-0",
  onCopied,
  onError,
}: {
  value: string;
  disabled?: boolean;
  className?: string;
  onCopied?: () => void;
  onError?: () => void;
}) {
  const { t } = useI18n();
  const { copied, copy } = useClipboard(2000);

  const handleCopy = useCallback<() => Promise<void>>(async () => {
    const error = await copy(value);

    if (error !== null) {
      onError?.();

      return;
    }

    onCopied?.();
  }, [copy, onCopied, onError, value]);

  const label = copied ? t("collection.gift.copied") : t("collection.gift.copy");

  return (
    <Button
      size="icon"
      variant="outline"
      className={className}
      disabled={disabled}
      hint={label}
      onClick={handleCopy}
    >
      {copied ? (
        <Check className="size-3.5" aria-hidden />
      ) : (
        <Copy className="size-3.5" aria-hidden />
      )}
    </Button>
  );
}

export default CopyLinkButton;
