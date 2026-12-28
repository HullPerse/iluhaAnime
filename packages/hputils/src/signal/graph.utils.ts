import { runSync } from "../attempt/attempt.ts";
import type { DerivedRec, NodeRec, Observation } from "../types/core/graph.d.ts";

function updateObservedFlag(node: NodeRec, lifecycle: Observation[]): boolean {
  const observed = node.subs.listeners.size > 0 || node.rev.size > 0;
  if (observed === node.observed) return false;
  node.observed = observed;
  const subs = observed ? node.onObserved : node.onUnobserved;
  if (subs && subs.listeners.size > 0) lifecycle.push({ subs, end: subs.nextOrder });

  return true;
}

export function updateObservation(root: NodeRec, lifecycle: Observation[]): void {
  if (!updateObservedFlag(root, lifecycle) || root.kind === "cell") return;
  const stack = [{ node: root, index: 0 }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index === frame.node.deps.length) {
      stack.pop();
      continue;
    }
    const dep = frame.node.deps[frame.index++];
    if (frame.node.observed) dep.rev.add(frame.node);
    else dep.rev.delete(frame.node);
    if (updateObservedFlag(dep, lifecycle) && dep.kind === "derived") {
      stack.push({ node: dep, index: 0 });
    }
  }
}

export function invalidate(root: NodeRec, queue: Set<NodeRec>): void {
  if (root.rev.size === 0) return;
  const stack = [root.rev.values()];
  while (stack.length > 0) {
    const next = stack[stack.length - 1].next();
    if (next.done) {
      stack.pop();
      continue;
    }
    const node = next.value;
    const direct = stack.length === 1;
    const pending = node.state !== "clean" && queue.has(node);
    if (direct) node.state = "dirty";
    else if (!pending) node.state = "pending";
    if (pending) continue;
    queue.add(node);
    if (node.rev.size > 0) stack.push(node.rev.values());
  }
}

export function createGraph(lifecycle: Observation[]) {
  let epoch = 0;
  let evaluating = 0;
  let tracking: Map<NodeRec, number> | undefined;

  const current = (node: DerivedRec): boolean =>
    node.state === "clean" && (node.observed || node.checked === epoch);

  const track = (node: NodeRec): void => {
    if (tracking && !tracking.has(node)) tracking.set(node, node.version);
  };

  const untrack = <T>(fn: () => T): T => {
    const previous = tracking;
    tracking = undefined;
    try {
      return fn();
    } finally {
      tracking = previous;
    }
  };

  const reconcile = (node: DerivedRec, deps: Map<NodeRec, number>): void => {
    if (node.observed) {
      for (const dep of deps.keys()) {
        if (dep.rev.has(node)) continue;
        dep.rev.add(node);
        if (!dep.observed) updateObservation(dep, lifecycle);
      }
      for (const dep of node.deps) {
        if (deps.has(dep)) continue;
        dep.rev.delete(node);
        updateObservation(dep, lifecycle);
      }
    }
    let index = 0;
    for (const [dep, version] of deps) {
      node.deps[index] = dep;
      node.depVersions[index++] = version;
    }
    node.deps.length = index;
    node.depVersions.length = index;
  };

  const compute = (node: DerivedRec): void => {
    const previous = tracking;
    const deps = node.dynamic ? (node.tracking ??= new Map()) : undefined;
    tracking = deps;
    node.failed = true;
    try {
      const value = node.compute(node.scratch);
      if (!node.hasValue || !Object.is(value, node.cached)) node.version++;
      node.cached = value;
      node.hasValue = true;
      node.failed = false;
    } finally {
      tracking = previous;
      if (deps) {
        if (!node.failed || deps.size > 0) reconcile(node, deps);
        deps.clear();
      }
    }
  };

  const begin = (node: DerivedRec, stack: DerivedRec[]): void => {
    if (node.resolving) throw new Error("signal cycle detected");
    node.resolving = true;
    node.stale = !node.hasValue || node.failed;
    node.cursor = 0;
    stack.push(node);
  };

  const refresh = (root: DerivedRec): void => {
    const start = epoch;
    const stack: DerivedRec[] = [];
    begin(root, stack);
    evaluating++;
    try {
      while (stack.length > 0) {
        const node = stack[stack.length - 1];
        const index = node.cursor;
        if (index < node.deps.length && !(node.dynamic && node.stale)) {
          const dep = node.deps[index];
          if (dep.kind === "derived" && !current(dep)) {
            begin(dep, stack);
            continue;
          }
          if (!node.dynamic) node.scratch[index] = dep.kind === "cell" ? dep.get() : dep.cached;
          if (dep.version !== node.depVersions[index]) node.stale = true;
          node.cursor++;
          continue;
        }
        if (node.stale) {
          compute(node);
          if (!node.dynamic) {
            for (let i = 0; i < node.deps.length; i++) node.depVersions[i] = node.deps[i].version;
          }
        }
        node.checked = epoch;
        node.state = "clean";
        node.resolving = false;
        stack.pop();
      }
    } finally {
      evaluating--;
      for (const node of stack) {
        node.resolving = false;
        node.state = "dirty";
      }
      if (start !== epoch) {
        root.checked = start;
        root.state = "pending";
      }
    }
  };

  const evaluate = (node: DerivedRec): Error | null => {
    if (node.resolving) return new Error("signal cycle detected");
    if (current(node)) return null;

    return runSync(() => refresh(node));
  };

  const pull = (node: DerivedRec): unknown => {
    const error = evaluate(node);
    if (error !== null) throw error;

    return node.cached;
  };

  const read = (node: DerivedRec): unknown => {
    const deps = tracking;
    const firstRead = deps !== undefined && !deps.has(node);
    if (firstRead) {
      if (node.resolving) throw new Error("signal cycle detected");
      deps.set(node, node.version);
    }
    const value = pull(node);
    if (firstRead) deps.set(node, node.version);

    return value;
  };

  return {
    pull,
    evaluate,
    read,
    track,
    untrack,
    advance: () => {
      epoch++;
    },
    isEvaluating: () => evaluating > 0,
  };
}
