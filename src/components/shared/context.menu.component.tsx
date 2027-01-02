import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { cn } from "cn";
import { useCallback, useEffect, useRef, useState, useContext } from "react";
import { SelectPortalBoxCtx } from "@/components/ui/select.portal.context";

import { useI18n } from "@/hooks/i18n.hook";
import { registerMenuCloser } from "@/lib/ui/context.menu.close.utils";
import { CTX_MENU_POPUP_CLASS as POPUP_CLASS } from "@/lib/ui/context.menu.styles.utils";
import { registerOverlay } from "@/store/overlay.store";
import type { ContextMenuProps } from "@/types/ui/context.menu";

import { MenuEntries } from "@/components/shared/context.menu/menu.entries.context.menu";

function ContextMenu({
  entries,
  content,
  children,
  className,
  open,
  defaultOpen = false,
  onOpenChange,
}: ContextMenuProps) {
  const { t } = useI18n();
  const container = useContext<HTMLElement | null>(SelectPortalBoxCtx);
  const [uncontrolledOpen, setUncontrolledOpen] = useState<boolean>(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolledOpen;
  const changeRef = useRef<ContextMenuProps["onOpenChange"]>(onOpenChange);

  useEffect(() => {
    changeRef.current = onOpenChange;
  }, [onOpenChange]);

  const setOpen = useCallback<(next: boolean) => void>(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      changeRef.current?.(next);
    },
    [isControlled],
  );

  const setOpenRef = useRef<(next: boolean) => void>(setOpen);
  useEffect(() => {
    setOpenRef.current = setOpen;
  }, [setOpen]);
  useEffect(() => {
    const close = (): void => {
      setOpenRef.current(false);
    };

    return registerMenuCloser(close);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    return registerOverlay(() => setOpen(false));
  }, [isOpen, setOpen]);

  const handleSetOpen = useCallback<(next: boolean) => void>((next) => setOpen(next), [setOpen]);

  return (
    <ContextMenuPrimitive.Root open={isOpen} onOpenChange={handleSetOpen}>
      <ContextMenuPrimitive.Trigger className="contents">{children}</ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal container={container ?? undefined}>
        <ContextMenuPrimitive.Positioner className="z-(--z-dialog) outline-none">
          <ContextMenuPrimitive.Popup data-no-wheel className={cn(POPUP_CLASS, className)}>
            {content ?? <MenuEntries entries={entries ?? []} t={t} />}
          </ContextMenuPrimitive.Popup>
        </ContextMenuPrimitive.Positioner>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  );
}

export default ContextMenu;
