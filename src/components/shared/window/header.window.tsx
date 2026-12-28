import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function WindowHeader({
  children,
  onBack,
  backDisabled,
}: {
  children: ReactNode;
  onBack?: () => void;
  backDisabled?: boolean;
}) {
  const { t } = useI18n();

  return (
    <header className="ui-titlebar relative min-h-7 shrink-0 justify-center px-8 py-1 text-center select-none">
      {onBack ? (
        <Button
          size="icon"
          onClick={onBack}
          disabled={backDisabled}
          aria-label={t("common.back")}
          hint={t("common.back")}
          className="absolute left-1 size-5"
        >
          <ArrowLeft aria-hidden="true" className="size-3" />
        </Button>
      ) : (
        <span aria-hidden="true" className="absolute left-1 flex gap-0.5">
          <span className="windows95-small-border bg-destructive size-2.5" />
          <span className="windows95-small-border bg-success size-2.5" />
        </span>
      )}
      {children}
    </header>
  );
}
