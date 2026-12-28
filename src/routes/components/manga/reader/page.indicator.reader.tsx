import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronUp } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useDismissOnOutside } from "@/hooks/manga/reader/dismiss.hook";
import { readerButton } from "@/config/manga/reader.chrome.config";

export function PageIndicator({
  page,
  counter,
  count,
  open,
  onOpenChange,
  trigger,
  onJump,
  percentMode = false,
}: {
  page: number;
  counter: string | number;
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  onJump: (page: number) => void;
  percentMode?: boolean;
}) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  useDismissOnOutside(open, root, () => onOpenChange(false));
  useEffect(() => {
    if (open) current.current?.scrollIntoView({ block: "center" });
  }, [open]);
  const percent = percentMode
    ? (page * 100) / Math.max(1, count - 1)
    : count > 0
      ? Math.min(100, ((page + 1) / count) * 100)
      : 0;
  const heading = t(percentMode ? "manga.novel.goToPosition" : "manga.reader.goToPage");
  const positionLabel = percentMode ? counter : `${counter} / ${count}`;
  const entryLabel = (index: number) =>
    percentMode ? `${Math.round((index * 100) / Math.max(1, count - 1))}%` : index + 1;

  const handleKeyDown = useCallback<(event: ReactKeyboardEvent<HTMLDivElement>) => void>(
    (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
      trigger.current?.focus();
    },
    [onOpenChange, trigger],
  );
  const handleOpenChange = useCallback<() => void>(() => onOpenChange(!open), [onOpenChange, open]);

  return (
    <div ref={root} className="pointer-events-auto relative" onKeyDown={handleKeyDown}>
      {open && (
        <div
          data-reader-ui
          className="ui-panel text-text absolute bottom-full left-1/2 z-(--z-sticky) mb-2 flex w-64 -translate-x-1/2 flex-col text-xs"
        >
          <div className="ui-titlebar justify-between gap-1">
            <span className="truncate">{heading}</span>
            <span className="shrink-0 font-normal tabular-nums opacity-80">{positionLabel}</span>
          </div>
          <div
            role="group"
            aria-label={heading}
            className="grid max-h-[min(24rem,60vh)] grid-cols-6 gap-1 overflow-y-auto p-1.5"
          >
            {Array.from({ length: count }, (_, index) => index).map((index) => (
              <Button
                key={index}
                ref={index === page ? current : undefined}
                variant={index === page ? "outline" : "default"}
                aria-current={index === page ? "true" : undefined}
                aria-label={
                  percentMode
                    ? String(entryLabel(index))
                    : t("manga.search.page", { page: index + 1 })
                }
                className="min-h-6 justify-center px-0 tabular-nums"
                onClick={() => {
                  onOpenChange(false);
                  trigger.current?.focus();

                  if (percentMode || index !== page) onJump(index);
                }}
              >
                {entryLabel(index)}
              </Button>
            ))}
          </div>
        </div>
      )}
      <Button
        variant="bare"
        size="none"
        hint={heading}
        ref={trigger}
        aria-expanded={open}
        className={`${readerButton} group relative flex min-h-7 min-w-24 cursor-pointer items-center justify-center gap-1 overflow-hidden px-2 text-xs tabular-nums hover:border-white/60`}
        onClick={handleOpenChange}
      >
        <span>{positionLabel}</span>
        <ChevronUp aria-hidden className="size-3 opacity-60 group-hover:opacity-100" />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-white/20">
          <span className="block h-full bg-white/80" style={{ width: `${percent}%` }} />
        </span>
      </Button>
    </div>
  );
}
