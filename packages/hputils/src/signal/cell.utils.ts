import { runSync } from "../attempt/attempt.ts";
import type { Subscribers } from "../types/core/graph.d.ts";
import type { Cell, Unsubscriber } from "../types/core/signal.d.ts";

export function createCell<T>(
  id: number,
  initial: T,
  changed: () => void,
  subscribe: Cell<T>["subscribe"],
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
    reset: () => cell.set(initial),
    subscribe,
  };

  return cell;
}

export function subscribe(subs: Subscribers, fn: () => void): Unsubscriber {
  const listener = { fn, order: subs.nextOrder++ };
  subs.listeners.add(listener);

  return () => {
    subs.listeners.delete(listener);
  };
}

export function createSubscribers(): Subscribers {
  return { listeners: new Set(), nextOrder: 0 };
}

export function notify(subs: Subscribers, end = subs.nextOrder): Error | null {
  if (subs.listeners.size === 0) return null;
  let failure: Error | null = null;
  for (const listener of subs.listeners) {
    if (listener.order >= end) break;
    const error = runSync(listener.fn);
    failure ??= error;
  }

  return failure;
}
