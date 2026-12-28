import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { parseTimecode } from "@/lib/player/playback.utils";
import { useDerived } from "@hullperse/hp_utils/react";
import { playbackIsLive } from "@/store/player.store";

const handleStopPropagation: (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void = (
  event,
) => event.stopPropagation();

function JumpToTime({
  onCommit,
  onClose,
}: {
  onCommit: (seconds: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const live = useDerived(playbackIsLive);
  const [value, setValue] = useState<string>("");
  const [invalid, setInvalid] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const errorId = useId();

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();

    return () => {
      const previous = previousFocusRef.current;

      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const handleSubmit = () => {
    const seconds = parseTimecode(value);

    if (seconds === null) {
      setInvalid(true);

      return;
    }

    onCommit(seconds);
    onClose();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();

      return;
    }

    if (event.key !== "Tab") return;
    const focusable = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("input, button:not([disabled])"),
    ];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (!first || !last) return;

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();

      return;
    }

    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (live) return null;

  return (
    <div
      role="presentation"
      className="absolute inset-0 z-(--z-raised) flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("player.media.jump.title")}
        className="windows95-active-border bg-primary flex flex-col gap-1 p-1"
        onClick={handleStopPropagation}
        onKeyDown={handleKeyDown}
      >
        <div className="flex gap-1">
          <input
            ref={inputRef}
            className="windows95-border bg-field focus-visible:outline-text placeholder:text-hint w-28 px-1 text-xs outline-none focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
            value={value}
            placeholder={t("player.media.jump.placeholder")}
            aria-label={t("player.media.jump.title")}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;

              if (event.key === "Enter") handleSubmit();
            }}
          />
          <Button className="h-6 px-2 text-xs" onClick={handleSubmit}>
            {t("player.media.jump.ok")}
          </Button>
          <Button
            size="icon"
            className="size-6"
            aria-label={t("player.media.panel.close")}
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        {invalid && (
          <span id={errorId} role="alert" className="text-destructive text-xs">
            {t("player.media.jump.invalid")}
          </span>
        )}
      </div>
    </div>
  );
}

export default JumpToTime;
