import { Children, isValidElement, useId } from "react";
import type { Key, ReactNode } from "react";
import { cn } from "cn";

import { attachWindowAside } from "@/store/window.store";
import { WindowAction } from "@/components/shared/window/action.window";
import { WindowContent } from "@/components/shared/window/content.window";
import { WindowHeader } from "@/components/shared/window/header.window";
import { useI18n } from "@/hooks/i18n.hook";

function WindowComponent({
  children,
  className,
  childrenClassName,
  label,
  contentKey,
  onBack,
  fullscreen = false,
}: {
  children: ReactNode;
  className?: string;
  childrenClassName?: string;
  label?: string;
  contentKey?: Key;
  onBack?: () => void;
  fullscreen?: boolean;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const resolvedLabel = label ?? t("common.menu");
  const resolvedContentKey = contentKey ?? resolvedLabel;

  if (fullscreen) {
    return (
      <section
        aria-label={resolvedLabel}
        data-window-scroll
        className={cn("bg-background h-full min-h-0 w-full min-w-0 overflow-y-auto", className)}
      >
        {children}
      </section>
    );
  }

  const windowChildren = Children.toArray(children);
  const actions = windowChildren.filter(
    (child) => isValidElement(child) && child.type === WindowAction,
  );
  const content = windowChildren.filter(
    (child) => !isValidElement(child) || child.type !== WindowAction,
  );

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "windows95-active-border bg-primary pointer-events-auto relative flex h-full min-h-0 w-full min-w-0 flex-col md:h-fit md:max-h-full md:w-144 md:max-w-full",
        className,
      )}
    >
      <WindowHeader onBack={onBack}>
        <span id={titleId} className="windows95-text text-title-text text-sm font-bold break-words">
          {resolvedLabel}
        </span>
        {actions}
      </WindowHeader>

      <div data-window-scroll className={cn("min-h-0 overflow-y-auto p-1", childrenClassName)}>
        <WindowContent>
          <div key={resolvedContentKey}>{content}</div>
        </WindowContent>
      </div>
      <div ref={attachWindowAside} data-window-aside className="contents" />
    </section>
  );
}

export default WindowComponent;
export { WindowAction };
