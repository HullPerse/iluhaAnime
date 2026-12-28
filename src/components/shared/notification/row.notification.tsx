import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { cn } from "cn";
import { AlertTriangle, Check, CheckCircle2, Copy, Info, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { createDispatch } from "@hullperse/hp_utils/match";
import { NOTIFICATION_TYPE_COLORS } from "@/config/system/notifications.config";
import { Debouncer } from "@hullperse/hp_utils/debounce";
import { attempt } from "@hullperse/hp_utils/attempt";
import { enterOrSpace } from "@/lib/ui/keyboard.utils";
import {
  COPIED_FEEDBACK_MS,
  copyNotification,
  formatRelativeTime,
} from "@/lib/core/ui/notification.utils";
import type { NotificationRowProps, NotificationType } from "@/types/core/notification";

const renderTypeIcon = createDispatch<[], ReactNode, NotificationType>()
  .cases({
    error: () => <XCircle className="size-2.5" />,
    info: () => <Info className="size-2.5" />,
    success: () => <CheckCircle2 className="size-2.5" />,
    warning: () => <AlertTriangle className="size-2.5" />,
  })
  .exhaustive();

function NotificationRow({ item, t, locale, markRead, clear, onOpen }: NotificationRowProps) {
  const [copied, setCopied] = useState<boolean>(false);
  const copyHideRef = useRef<Debouncer<[]> | null>(null);
  const openable = Boolean(item.target);

  useEffect(() => () => copyHideRef.current?.cancel(), []);

  const handleOpen = () => {
    markRead(item.id);

    if (item.target) onOpen(item);
  };

  const handleCopy = useCallback<() => Promise<void>>(async () => {
    const [, error] = await attempt(copyNotification(item));

    if (error) return;
    setCopied(true);

    if (copyHideRef.current === null) {
      copyHideRef.current = new Debouncer(() => setCopied(false), {
        wait: COPIED_FEEDBACK_MS,
      });
    }

    copyHideRef.current.maybeExecute();
  }, [item, setCopied, copyHideRef]);

  const handleClick = useCallback<
    (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (e) => {
      e.stopPropagation();
      handleCopy();
    },
    [handleCopy],
  );
  const handleButtonClick = useCallback<
    (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (e) => {
      e.stopPropagation();
      clear(item.id);
    },
    [clear, item],
  );

  return (
    <div
      className={cn(
        "border-muted/30 hover:bg-surface/50 flex cursor-pointer items-start gap-1 border-b px-1 py-0.5",
        item.read && "opacity-60",
      )}
      onClick={handleOpen}
      role={openable ? "button" : undefined}
      tabIndex={openable ? 0 : undefined}
      title={openable ? t("notification.open") : undefined}
      onKeyDown={openable ? enterOrSpace(handleOpen) : undefined}
    >
      <span className={cn("mt-0.5 shrink-0", NOTIFICATION_TYPE_COLORS[item.type])}>
        {item.progress ? <SmallLoader size={2.5} /> : renderTypeIcon(item.type)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className="windows95-text min-w-0 flex-1 truncate text-xs font-bold">
            {item.title}
          </span>
          <span className="text-hint shrink-0 text-xs">
            {formatRelativeTime(item.timestamp, locale)}
          </span>
        </div>
        {item.message && (
          <div className="text-hint truncate text-xs" title={item.message}>
            {item.message}
          </div>
        )}
      </div>
      <Button
        size="icon"
        className="h-4 w-4 shrink-0 opacity-60 hover:opacity-100"
        hint={t("notification.copy")}
        onClick={handleClick}
      >
        {copied ? <Check className="size-2" /> : <Copy className="size-2" />}
      </Button>
      <Button
        rendered={!item.progress}
        size="icon"
        className="h-4 w-4 shrink-0 opacity-60 hover:opacity-100"
        hint={t("notification.dismiss")}
        onClick={handleButtonClick}
      >
        <X className="size-2" />
      </Button>
    </div>
  );
}

export default NotificationRow;
