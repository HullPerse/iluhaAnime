import { Menu, MousePointerClick, TextCursorInput } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useI18n } from "@/hooks/i18n.hook";
import {
  hintLayoutsEqual,
  measureBadgeLayouts,
  resolveBadgeCollision,
} from "@/lib/core/hotkeys/hints.hotkeys.utils";
import { badgeClass } from "@/lib/ui/badge.class.utils";
import type { HintBadgeLayout } from "@/types/core/hints.hotkeys";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import type { ScheduledTask } from "@/types/core/shared";
import { useCell } from "@hullperse/hp_utils/react";
import { vimAtoms } from "@/store/vim.store";

function KeyboardHintOverlay() {
  const { t } = useI18n();
  const hints = useCell(vimAtoms.hints);
  const [layouts, setLayouts] = useState<HintBadgeLayout[]>([]);

  useEffect(() => {
    if (!hints.open) {
      setLayouts([]);

      return;
    }

    const measure = () => {
      const next = resolveBadgeCollision(measureBadgeLayouts(hints.badges, hints.pinned, t));
      setLayouts((prev) => (hintLayoutsEqual(prev, next) ? prev : next));
    };

    measure();
    let task: ScheduledTask | null = null;
    const schedule = () => {
      if (task) return;
      task = scheduleTask("raf", 0, () => {
        task = null;
        measure();
      });
    };

    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    return () => {
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      task?.cancel();
    };
  }, [hints.open, hints.badges, hints.pinned, t]);

  useEffect(() => {
    if (!hints.open || hints.pinned === null) return;
    const element = hints.badges.find((badge) => badge.label === hints.pinned)?.element;

    if (!element) return;
    element.classList.add("target-marked");

    return () => element.classList.remove("target-marked");
  }, [hints.open, hints.pinned, hints.badges]);

  if (typeof document === "undefined" || !hints.open || layouts.length === 0) return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-(--z-overlay)" aria-hidden="true">
      {layouts.map((layout) => (
        <span
          key={layout.label}
          className={badgeClass(layout)}
          style={{
            top: layout.top,
            left: layout.left,
            zIndex: layout.pinned ? "var(--z-sticky)" : "var(--z-panel)",
          }}
        >
          {layout.pinned && layout.description ? (
            <span className="max-w-64 truncate">{layout.description}</span>
          ) : (
            <>
              <span>{layout.label}</span>
              {layout.variant === "ctrl" && <MousePointerClick className="size-2.5" />}
              {layout.variant === "contextmenu" && <Menu className="size-2.5" />}
              {layout.variant === "focus" && <TextCursorInput className="size-2.5" />}
            </>
          )}
        </span>
      ))}
      {hints.overflow > 0 && (
        <span className="windows95-text windows95-border bg-secondary text-title-text text-2xs absolute right-2 bottom-2 px-1 py-0.5">
          {t("keybind.vim.overflow", { count: hints.overflow })}
        </span>
      )}
    </div>,
    document.body,
  );
}

export default KeyboardHintOverlay;
