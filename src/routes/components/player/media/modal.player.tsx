import type { KeyboardEvent as ReactKeyboardEvent, SyntheticEvent } from "react";
import { cn } from "cn";
import { Monitor, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button.component";
import { SelectPortalBoxCtx } from "@/components/ui/select.portal.context";
import { useI18n } from "@/hooks/i18n.hook";

function hasOpenListbox(dialog: HTMLElement): boolean {
  const lists = [...dialog.querySelectorAll<HTMLElement>('[role="listbox"]')];

  return lists.some(
    (list) => list.closest("[data-open]") !== null || list.getBoundingClientRect().width > 0,
  );
}

const handleCancel: (event: SyntheticEvent<HTMLDialogElement, Event>) => void = (event) => {
  const condition = event.target instanceof HTMLElement && hasOpenListbox(event.target);

  if (condition) {
    event.preventDefault();
  }
};

function PlayerModal({
  header,
  onClose,
  className,
  children,
}: {
  header: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef<() => void>(onClose);
  const backdropPressRef = useRef<boolean>(false);
  const backdropReleaseRef = useRef<boolean>(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;
    const previous =
      returnFocusRef.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    returnFocusRef.current = previous;
    const handleClose = () => onCloseRef.current();
    dialog.addEventListener("close", handleClose);

    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }

    return () => {
      dialog.removeEventListener("close", handleClose);

      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== "Escape") return;

    if (hasOpenListbox(event.currentTarget)) return;
    event.preventDefault();
    event.stopPropagation();
    onCloseRef.current();
  };

  const handleref = useCallback<(node: HTMLDialogElement | null) => void>(
    (node) => {
      dialogRef.current = node;
      setPortalContainer(node);
    },
    [dialogRef, setPortalContainer],
  );
  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;
    const handleBackdropPress = (event: MouseEvent): void => {
      backdropPressRef.current = event.target === event.currentTarget;
    };
    const handleBackdropRelease = (event: MouseEvent): void => {
      backdropReleaseRef.current = event.target === event.currentTarget;
    };
    const handleBackdropClick = (event: MouseEvent): void => {
      if (event.target !== event.currentTarget) return;

      if (!backdropPressRef.current || !backdropReleaseRef.current) return;
      onCloseRef.current();
    };
    dialog.addEventListener("mousedown", handleBackdropPress);
    dialog.addEventListener("mouseup", handleBackdropRelease);
    dialog.addEventListener("click", handleBackdropClick);

    return () => {
      dialog.removeEventListener("mousedown", handleBackdropPress);
      dialog.removeEventListener("mouseup", handleBackdropRelease);
      dialog.removeEventListener("click", handleBackdropClick);
    };
  }, [backdropPressRef, backdropReleaseRef]);

  return (
    <>
      <style>{`dialog.player-modal::backdrop{background:transparent;}`}</style>
      <dialog
        ref={handleref}
        aria-label={header}
        className="player-modal fixed inset-0 z-(--z-popover) m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-black/50 p-0"
        onCancel={handleCancel}
        onKeyDownCapture={handleKeyDown}
        data-hotkeys-disabled
        data-no-wheel
      >
        <SelectPortalBoxCtx.Provider value={portalContainer}>
          <section
            className={cn(
              "windows95-active-border bg-primary flex max-h-[80%] flex-col",
              className,
            )}
          >
            <section className="bg-secondary flex w-full flex-row items-center justify-between p-1">
              <div className="flex min-w-0 flex-row items-center gap-1">
                <Monitor className="size-3 shrink-0 text-white" />
                <span className="windows95-text line-clamp-1 font-bold text-white">{header}</span>
              </div>
              <div className="flex shrink-0 flex-row items-center gap-0.5">
                <Button
                  variant="bare"
                  size="none"
                  className="windows95-active-border windows95-text bg-primary text-text flex size-4 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
                  aria-label={t("player.media.panel.close")}
                  onClick={onClose}
                >
                  <X className="size-2.5" />
                </Button>
              </div>
            </section>
            <section className="bg-primary flex w-full flex-1 flex-col gap-1 overflow-y-auto p-2">
              {children}
            </section>
          </section>
        </SelectPortalBoxCtx.Provider>
      </dialog>
    </>
  );
}

export default PlayerModal;
