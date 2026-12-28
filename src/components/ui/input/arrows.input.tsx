import { ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function InputArrows({
  disabled,
  onStep,
}: {
  disabled?: boolean;
  onStep: (delta: 1 | -1) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col items-center">
      <Button
        variant="bare"
        size="none"
        tabIndex={-1}
        disabled={disabled}
        aria-label={t("common.increase")}
        className="text-hint hover:text-text flex h-3 w-4 items-center justify-center disabled:cursor-default"
        onClick={() => onStep(1)}
      >
        <ChevronUp className="size-3" aria-hidden />
      </Button>
      <Button
        variant="bare"
        size="none"
        tabIndex={-1}
        disabled={disabled}
        aria-label={t("common.decrease")}
        className="text-hint hover:text-text flex h-3 w-4 items-center justify-center disabled:cursor-default"
        onClick={() => onStep(-1)}
      >
        <ChevronDown className="size-3" aria-hidden />
      </Button>
    </div>
  );
}
