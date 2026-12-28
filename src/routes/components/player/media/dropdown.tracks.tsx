import { cn } from "cn";
import { Check, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import type { DropdownOption } from "@/types/core/dropdown.tracks";
import { Button } from "@/components/ui/button.component";

const CLOSE_DEFS: ResolvedHotkeyDef<"close">[] = [
  { id: "close", chord: "Escape", repeat: "once", keybindId: "menu.close" },
];

function TrackDropdown({
  label,
  options,
  value,
  noneLabel,
  allowNone = false,
  addLabel,
  onSelect,
  onAdd,
  onOptionHover,
  disabled = false,
  className,
}: {
  label: string;
  options: DropdownOption[];
  value: string | null;
  noneLabel?: string;
  allowNone?: boolean;
  addLabel?: string;
  onSelect: (value: string | "no") => void;
  onAdd?: () => void;
  onOptionHover?: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState<boolean>(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = options.find((option) => option.value === value);
  const currentTitle = current
    ? [current.main, current.hint].filter(Boolean).join(" - ")
    : (noneLabel ?? "");
  const noneSelected = value === null;

  useResolvedHotkeys(CLOSE_DEFS, {
    enabled: open,
    onAction: () => setOpen(false),
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const condition =
        ref.current && event.target instanceof Node && !ref.current.contains(event.target);

      if (condition) {
        setOpen(false);
      }
    };

    window.addEventListener("mousedown", onDown);

    return () => {
      window.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const handleSetOpen = useCallback<() => void>(() => setOpen((value) => !value), [setOpen]);
  const handleClick = useCallback<() => void>(() => {
    onSelect("no");
    setOpen(false);
  }, [onSelect, setOpen]);

  return (
    <div ref={ref} className={cn("relative flex items-center gap-0.5", className)}>
      <Button
        variant="bare"
        size="none"
        className={cn(
          "windows95-font windows95-border text-text bg-field flex h-5 max-w-24 min-w-18 items-center gap-1 px-1 text-[11px] outline-none hover:cursor-pointer focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted",
          disabled && "cursor-default opacity-50",
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.main ?? noneLabel ?? ""}`}
        disabled={disabled}
        title={currentTitle}
        onClick={handleSetOpen}
      >
        <span className="truncate">
          {label}: {current?.main ?? noneLabel ?? ""}
        </span>
      </Button>
      {onAdd && (
        <Button
          variant="bare"
          size="none"
          hint={addLabel}
          className="windows95-active-border bg-primary text-text flex size-4 shrink-0 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
          onClick={onAdd}
        >
          <Plus className="size-2.5" />
        </Button>
      )}
      {open && (
        <div
          className="windows95-border bg-primary absolute bottom-full left-0 z-(--z-dialog) mb-0.5 flex max-w-80 min-w-56 flex-col"
          role="listbox"
        >
          {noneLabel && allowNone && (
            <Button
              variant="bare"
              size="none"
              role="option"
              aria-selected={noneSelected}
              className={cn(
                "text-text hover:text-primary hover:bg-secondary bg-field flex w-full items-center gap-1 px-1 py-0.5 text-left text-[11px] hover:cursor-pointer",
                noneSelected && "bg-secondary text-primary",
              )}
              onClick={handleClick}
            >
              <span className="size-3 shrink-0" />
              <span className="truncate">{noneLabel}</span>
            </Button>
          )}
          {options.map((option) => {
            const selected = option.value === value;

            return (
              <Button
                variant="bare"
                size="none"
                key={option.value}
                role="option"
                aria-selected={selected}
                className={cn(
                  "text-text hover:text-primary hover:bg-secondary bg-field flex w-full items-center gap-1 px-1 py-0.5 text-left text-[11px] hover:cursor-pointer",
                  selected && "bg-secondary text-primary",
                )}
                onPointerEnter={() => onOptionHover?.(option.value)}
                onFocus={() => onOptionHover?.(option.value)}
                onClick={() => {
                  onSelect(option.value);
                  setOpen(false);
                }}
              >
                {selected ? (
                  <Check className="size-3 shrink-0" />
                ) : (
                  <span className="size-3 shrink-0" />
                )}
                <span className="min-w-0 flex-1 truncate">{option.main}</span>
                {option.hint && <span className="shrink-0 opacity-70">{option.hint}</span>}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default TrackDropdown;
