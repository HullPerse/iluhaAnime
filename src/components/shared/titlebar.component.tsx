import type { MouseEvent as ReactMouseEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";

const CONTROL_CLASS = "relative h-5 w-5";
const CONTROL_ICON_CLASS = "size-2.5";

import { startsOnControl, runPlayerHeaderAction as run } from "@/lib/player/player.header.utils";

const handleMouseDown: (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void = (event) => {
  if (event.button !== 0 || startsOnControl(event.target)) return;
  run(getCurrentWindow().startDragging(), "titlebar.drag");
};
const handleRun: () => void = () => run(getCurrentWindow().minimize(), "titlebar.minimize");
const handleClick: () => void = () => run(getCurrentWindow().close(), "titlebar.close");

function TitleBar({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useI18n();
  const [maximized, setMaximized] = useState<boolean>(false);

  useEffect(() => {
    const appWindow = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | undefined;

    const syncMaximized = () => {
      appWindow
        .isMaximized()
        .then((value) => {
          if (!disposed) setMaximized(value);

          return null;
        })
        .catch((error) => reportBackgroundError("titlebar.maximized", error));
    };

    syncMaximized();
    appWindow
      .onResized(syncMaximized)
      .then((cleanup) => {
        if (disposed) cleanup();
        else unlisten = cleanup;

        return null;
      })
      .catch((error) => reportBackgroundError("titlebar.resized", error));

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const handleToggleMaximize = useCallback<() => void>(() => {
    run(getCurrentWindow().toggleMaximize(), "titlebar.toggleMaximize");
  }, []);

  const maximizeLabel = maximized ? t("window.restore") : t("window.maximize");

  const handleDoubleClick = useCallback<
    (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void
  >(
    (event) => {
      if (startsOnControl(event.target)) return;
      handleToggleMaximize();
    },
    [handleToggleMaximize],
  );

  return (
    <div
      role="presentation"
      className="ui-titlebar justify-between select-none"
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
    >
      <span className="windows95-text text-title-text min-w-0 flex-1 truncate font-bold">
        {title}
      </span>
      <div className="flex shrink-0 flex-row items-center gap-0.5" data-no-drag>
        {children}
        <Button
          size="icon"
          className={CONTROL_CLASS}
          hint={t("window.minimize")}
          onClick={handleRun}
        >
          <Minus className={CONTROL_ICON_CLASS} />
        </Button>
        <Button
          size="icon"
          className={CONTROL_CLASS}
          hint={maximizeLabel}
          onClick={handleToggleMaximize}
        >
          {maximized ? (
            <Copy className={CONTROL_ICON_CLASS} />
          ) : (
            <Square className={CONTROL_ICON_CLASS} />
          )}
        </Button>
        <Button
          size="icon"
          className={CONTROL_CLASS}
          hint={t("common.close")}
          onClick={handleClick}
        >
          <X className={CONTROL_ICON_CLASS} />
        </Button>
      </div>
    </div>
  );
}

export default TitleBar;
