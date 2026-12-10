import { RotateCw, TriangleAlert } from "lucide-react";

import { StatePanel } from "@/components/shared/state/panel.state";
import { Button } from "@/components/ui/button.component";

export function ErrorState({
  title,
  message,
  retryLabel,
  onRetry,
  framed = true,
  className,
}: {
  title: string;
  message?: string;
  retryLabel?: string;
  onRetry?: () => void;
  framed?: boolean;
  className?: string;
}) {
  return (
    <StatePanel
      alert
      framed={framed}
      className={className}
      icon={<TriangleAlert className="text-destructive size-9 shrink-0" aria-hidden />}
      title={title}
      description={message}
      action={
        onRetry && retryLabel ? (
          <Button variant="outline" onClick={onRetry}>
            <RotateCw className="size-3.5" aria-hidden />
            {retryLabel}
          </Button>
        ) : undefined
      }
    />
  );
}
