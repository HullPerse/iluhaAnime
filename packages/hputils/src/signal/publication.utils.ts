import { attemptSync } from "../attempt/attempt.ts";
import { createSubscribers, notify, subscribe } from "./cell.utils.ts";
import { createGraph, invalidate, updateObservation } from "./graph.utils.ts";
import type { CellRec, NodeRec, Observation } from "../types/core/graph.d.ts";
import type { Unsubscriber } from "../types/core/signal.d.ts";

export function createPublisher() {
  let depth = 0;
  let flushing = false;
  let flushId = 0;
  const queue = new Set<NodeRec>();
  const lifecycle: Observation[] = [];
  const graph = createGraph(lifecycle);
  const storeSubs = createSubscribers();

  const publish = (node: NodeRec): Error | null => {
    if (node.subs.listeners.size === 0) return null;
    if (node.kind === "derived") {
      const error = graph.evaluate(node);
      if (error !== null) return error;
      const needsRefresh =
        node.state === "pending" && node.deps.some((dep, i) => dep.version !== node.depVersions[i]);
      if (needsRefresh) queue.add(node);
      const value = node.cached;
      if (Object.is(value, node.published)) return null;
      node.published = value;
    }

    return notify(node.subs);
  };

  const flush = (): void => {
    if (depth > 0 || flushing || graph.isEvaluating()) return;
    if (queue.size === 0 && lifecycle.length === 0) return;
    flushing = true;
    flushId++;
    let failure: Error | null = null;
    try {
      while (queue.size > 0 || lifecycle.length > 0) {
        for (const { subs, end } of lifecycle) {
          const error = notify(subs, end);
          failure ??= error;
        }
        lifecycle.length = 0;
        if (queue.size === 0) continue;
        for (const node of queue) {
          queue.delete(node);
          const error = publish(node);
          failure ??= error;
        }
        const error = notify(storeSubs);
        failure ??= error;
      }
    } finally {
      flushing = false;
    }
    if (failure !== null) throw failure;
  };

  const batch = <T>(fn: () => T): T => {
    depth++;
    const [value, error] = attemptSync(fn);
    depth--;
    const [, flushError] = attemptSync(flush);
    if (error !== null) throw error;
    if (flushError !== null) throw flushError;

    return value;
  };

  const subscribeTo = (rec: NodeRec, fn: () => void): Unsubscriber => {
    if (rec.kind === "derived" && rec.subs.listeners.size === 0) rec.published = graph.pull(rec);
    const unsubscribe = subscribe(rec.subs, fn);
    if (!rec.observed) updateObservation(rec, lifecycle);

    const dispose = () => {
      unsubscribe();
      if (rec.kind === "derived" && rec.subs.listeners.size === 0) rec.published = undefined;
      updateObservation(rec, lifecycle);
      if (lifecycle.length > 0) flush();
    };
    if (lifecycle.length > 0) {
      const [, error] = attemptSync(flush);
      if (error !== null) {
        attemptSync(dispose);
        throw error;
      }
    }

    return dispose;
  };

  const changed = (rec: CellRec): void => {
    rec.version++;
    graph.advance();
    const unobserved = !rec.observed && storeSubs.listeners.size === 0;
    if (unobserved && depth === 0 && !flushing) return;
    invalidate(rec, queue);
    queue.add(rec);
    flush();
  };

  const flushPending = (): void => {
    if (lifecycle.length > 0 || queue.size > 0) flush();
  };

  return {
    graph,
    batch,
    changed,
    subscribeTo,
    flushPending,
    schedule: (node: NodeRec) => {
      queue.add(node);
    },
    getFlushId: () => flushId,
    subscribeAll: (fn: () => void) => subscribe(storeSubs, fn),
  };
}
