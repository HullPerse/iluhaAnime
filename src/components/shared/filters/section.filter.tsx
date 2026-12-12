import type { ReactNode } from "react";

export function FilterSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-1.5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <p className="windows95-text text-text font-bold">{title}</p>
        {action}
      </div>
      {children}
    </section>
  );
}
