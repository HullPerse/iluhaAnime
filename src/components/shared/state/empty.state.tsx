import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { StatePanel } from "@/components/shared/state/panel.state";

export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  framed = false,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
  framed?: boolean;
  className?: string;
}) {
  return (
    <StatePanel
      icon={Icon ? <Icon className="text-muted size-9 shrink-0" aria-hidden /> : undefined}
      title={title}
      description={hint}
      action={action}
      framed={framed}
      className={className}
    />
  );
}
