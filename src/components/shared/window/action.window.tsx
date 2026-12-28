import type { ReactNode } from "react";

export function WindowAction({ children }: { children: ReactNode }) {
  return <div className="absolute right-2">{children}</div>;
}
