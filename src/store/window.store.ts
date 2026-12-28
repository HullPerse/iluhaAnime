import { createSimpleCell } from "@hullperse/hp_utils/shared";

export const windowAsideHost = createSimpleCell<HTMLDivElement | null>(null);

export function attachWindowAside(host: HTMLDivElement | null) {
  if (!host) return;
  windowAsideHost.set(host);

  return () => {
    if (windowAsideHost.get() === host) windowAsideHost.set(null);
  };
}
