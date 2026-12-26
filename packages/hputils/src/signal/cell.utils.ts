import { attemptSync } from "../attempt/attempt.ts";
import type { Cell, Unsubscriber } from "../types/core/signal.d.ts";

export function createCell<T>(
  id: number,
  initial: T,
  changed: () => void,
  subscribe: Cell<T>["subscribe"]
): Cell<T> {
  let value = initial;
  const cell: Cell<T> = {
    id,
    get: () => value,
    set: (next) => {
      if (Object.is(value, next)) return;
      value = next;
      changed();
    },
    update: (fn) => cell.set(fn(value)),
    subscribe,
  };

  return cell;
}

export function subscribe(subs: Set<() => void>, fn: () => void): Unsubscriber {
  const listener = () => fn();
  subs.add(listener);

  return () => {
    subs.delete(listener);
  };
}

export function notify(subs: Set<() => void>): Error | null {
  if (subs.size === 0) return null;
  let failure: Error | null = null;
  for (const listener of [...subs]) {
    if (!subs.has(listener)) continue;
    const [, error] = attemptSync(listener);
    failure ??= error;
  }

  return failure;
}
