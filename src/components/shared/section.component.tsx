import { cn } from "cn";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useId } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { Button } from "@/components/ui/button.component";

function Section({
  header,
  children,
  className,
  onExpand,
  expanded = false,
  files,
}: {
  header: string;
  children: ReactNode;
  className?: string;
  onExpand?: () => void;
  expanded?: boolean;
  files?: number;
}) {
  const contentId = useId();
  const { t } = useI18n();

  return (
    <section className="windows95-border" aria-label={header}>
      <header className="bg-secondary windows95-text text-title-text flex w-full flex-row items-center justify-between px-1 py-0.5 font-bold">
        <span>
          {header} {onExpand && files ? `[${files}]` : null}
        </span>

        {onExpand && (
          <Button
            variant="bare"
            size="none"
            aria-expanded={expanded}
            aria-controls={contentId}
            aria-label={expanded ? t("common.collapse") : t("common.expand")}
            className="windows95-text bg-secondary hover:bg-muted text-title-text flex size-5 cursor-pointer items-center justify-center gap-1 px-0.5 py-0.5 text-center select-none"
            onClick={onExpand}
          >
            {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          </Button>
        )}
      </header>

      <div id={contentId} hidden={onExpand && !expanded} className={cn("p-2", className)}>
        {children}
      </div>
    </section>
  );
}

export default Section;
