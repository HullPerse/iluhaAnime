import type { TranslationKey, TranslationVariables } from "@/types/core/i18n";
import type { ComponentType, ReactNode } from "react";

interface ContextMenuItem {
  kind: "item";
  id: string;
  label: TranslationKey;
  labelVars?: TranslationVariables;
  rawText?: string;
  icon?: ComponentType<{ className?: string }>;
  color?: string;
  hint?: string;
  checked?: boolean;
  onSelect: () => void;
  disabled?: boolean;
  variant?: "default" | "destructive";
}

interface ContextMenuSubmenu {
  kind: "submenu";
  id: string;
  label: TranslationKey;
  labelVars?: TranslationVariables;
  rawText?: string;
  icon?: ComponentType<{ className?: string }>;
  color?: string;
  hint?: string;
  disabled?: boolean;
  entries: readonly ContextMenuEntry[];
}

export type ContextMenuEntry = ContextMenuItem | ContextMenuSubmenu | ContextMenuSeparator;

interface ContextMenuSeparator {
  kind: "separator";
  id: string;
}

export interface ContextMenuProps {
  entries?: readonly ContextMenuEntry[];
  content?: ReactNode;
  children: ReactNode;
  className?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}
