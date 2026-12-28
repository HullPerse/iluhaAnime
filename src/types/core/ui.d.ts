import type { UseQueryResult } from "@tanstack/react-query";
import type { CSSProperties, ComponentProps, ImgHTMLAttributes, ReactNode } from "react";

interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

export interface SelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly (SelectOption<NoInfer<T>> & { style?: CSSProperties })[];
  className?: string;
  placeholder?: string;
  arrow?: boolean;
  disabled?: boolean;
  searchable?: boolean;
  indexed?: boolean;
  label?: string;
}

export type ComboboxProps<T extends string = string> = Omit<SelectProps<T>, "searchable">;

export interface PasswordInputProps extends Omit<ComponentProps<"input">, "type"> {
  wrapperClassName?: string;
}

export type InputProps = ComponentProps<"input"> & {
  arrows?: boolean;
  amount?: boolean;
  passwordToggle?: boolean;
  onValueChange?: (value: string) => void;
};

export interface ListProps<T> {
  items: readonly T[];
  as?: "ul" | "div";
  className?: string;
  children: (item: T, index: number) => ReactNode;
}

export interface FieldProps {
  label: string;
  htmlFor: string;
  error?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}

export interface StampProps {
  children: ReactNode;
  className?: string;
}

export interface QueryMessageProps {
  kind: "loading" | "error";
  text?: string;
  className?: string;
}

export interface QueryContentProps<T> {
  query: Pick<UseQueryResult<T>, "data" | "isPending" | "error" | "refetch">;
  loadingText: string;
  messageClassName?: string;
  children: (data: T) => ReactNode;
}

export interface ImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  type?: "cover" | "contain";
}

export interface ModalPager {
  index: number;
  total: number;
  label?: string;
  onPrevious: () => void;
  onNext: () => void;
}

export type ModalWidth = "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl";

export interface ModalWindow {
  header: string;
  onClose: () => void;
  canClose?: () => boolean;
  onBack?: () => void;
  headerActions?: ReactNode;
  pager?: ModalPager;
  className?: string;
  contentClassName?: string;
  width?: ModalWidth;
  style?: CSSProperties;
  hideHeader?: boolean;
  hideBackdrop?: boolean;
  modal?: boolean;
  trackOverlay?: boolean;
  children?: ReactNode;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive";
  onConfirm: () => void;
  onCancel: () => void;
  onClose?: () => void;
}

export interface ErrorBoundaryProps {
  children: ReactNode;
  onResetCache?: () => void;
  onReloadPage?: () => void;
}

export interface ErrorBoundaryState {
  error: Error | null;
}

export interface TabEntry<T extends string> {
  id: T;
  label: string;
  color?: string | null;
  badge?: number;
  disabled?: boolean;
  disabledReason?: string;
}

export interface FilterChoice<T extends string = string> {
  id: T;
  label: string;
}

export type ToolDownloadStatus = "checking" | "ok" | "missing" | "downloading";
