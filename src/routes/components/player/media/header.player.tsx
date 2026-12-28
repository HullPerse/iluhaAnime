import type { MouseEvent as ReactMouseEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Maximize, Maximize2, Minimize, Minimize2, Settings, X } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { startsOnControl, runPlayerHeaderAction as run } from "@/lib/player/player.header.utils";

const handleMouseDown: (event: ReactMouseEvent<HTMLElement, MouseEvent>) => void = (event) => {
  if (event.button !== 0 || startsOnControl(event.target)) return;
  run(getCurrentWindow().startDragging(), "player-header.drag");
};
const handleDoubleClick: (event: ReactMouseEvent<HTMLElement, MouseEvent>) => void = (event) => {
  if (startsOnControl(event.target)) return;
  run(getCurrentWindow().toggleMaximize(), "player-header.toggleMaximize");
};

function PlayerHeader({
  title,
  cinema,
  fullscreen,
  onOpenSettings,
  onToggleCinema,
  onToggleFullscreen,
  onClose,
}: {
  title: string;
  cinema: boolean;
  fullscreen: boolean;
  onOpenSettings: () => void;
  onToggleCinema: () => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const fullscreenTitle = useKeybindTitle(
    t("player.media.panel.fullscreen"),
    "player.toggleFullscreen",
  );

  return (
    <div
      role="toolbar"
      aria-label={title}
      className="bg-secondary flex w-full flex-row items-center justify-between p-1 select-none"
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
    >
      <span className="windows95-text line-clamp-1 font-bold text-white">{title}</span>
      <div className="flex flex-row items-center gap-1" data-no-drag>
        <Button
          size="icon"
          className="size-4"
          hint={t("player.media.panel.settings")}
          onClick={onOpenSettings}
        >
          <Settings className="size-3" />
        </Button>
        <Button
          size="icon"
          className="size-4"
          title={cinema ? t("player.media.header.cinema.exit") : t("player.media.header.cinema")}
          aria-label={t("player.media.header.cinema")}
          onClick={onToggleCinema}
        >
          {cinema ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
        </Button>
        <Button
          size="icon"
          className="size-4"
          title={fullscreenTitle}
          aria-label={t("player.media.panel.fullscreen")}
          onClick={onToggleFullscreen}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </Button>
        <Button
          size="icon"
          className="size-4"
          aria-label={t("player.media.panel.close")}
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
    </div>
  );
}

export default PlayerHeader;
