import { attemptSync } from "../attempt/attempt.ts";
import { createCell, notify, subscribe } from "./cell.utils.ts";
import type { CellRec, DerivedRec, NodeRec } from "../types/core/graph.d.ts";
import type { Cell, Derived, Readable, SignalStore, Unsubscriber } from "../types/core/signal.d.ts";

function pull(rec: NodeRec, resolving: Set<DerivedRec>): unknown {
  if (rec.kind === "cell") return rec.get();
  if (resolving.has(rec)) throw new Error("signal cycle detected");
  resolving.add(rec);
  const [, error] = attemptSync(() => {
    let stale = !rec.hasValue;
    for (let i = 0; i < rec.deps.length; i++) {
      const dep = rec.deps[i];
      rec.scratch[i] = pull(dep, resolving);
      if (dep.version !== rec.depVersions[i]) stale = true;
    }
    if (!stale) return;
    const value = rec.compute(rec.scratch);
    if (!rec.hasValue || !Object.is(value, rec.cached)) rec.version++;
    rec.cached = value;
    rec.hasValue = true;
    for (let i = 0; i < rec.deps.length; i++) rec.depVersions[i] = rec.deps[i].version;
  });
  resolving.delete(rec);
  if (error !== null) throw error;

  return rec.cached;
}

function isObserved(rec: NodeRec): boolean {
  return rec.subs.size > 0 || rec.rev.size > 0;
}

function attach(rec: NodeRec): void {
  if (rec.kind === "cell") return;
  for (const dep of rec.deps) {
    const observed = isObserved(dep);
    dep.rev.add(rec);
    if (!observed) attach(dep);
  }
}

function detach(rec: NodeRec): void {
  if (rec.kind === "cell" || isObserved(rec)) return;
  for (const dep of rec.deps) {
    dep.rev.delete(rec);
    detach(dep);
  }
}

/** Derived nodes retain upstream links only while observed. Reads update the cache independently of publication. */
export function createSignalStore(): SignalStore {
  let nextId = 0;
  let depth = 0;
  let flushing = false;
  const queue = new Set<NodeRec>();
  const resolving = new Set<DerivedRec>();
  const handles = new WeakMap<Readable<unknown>, NodeRec>();
  const atoms = new Map<string, Cell<unknown>>();
  const storeSubs = new Set<() => void>();

  const enqueue = (node: NodeRec, visited: Set<NodeRec>): void => {
    if (visited.has(node)) return;
    visited.add(node);
    queue.add(node);
    for (const child of node.rev) enqueue(child, visited);
  };

  const publish = (node: NodeRec): Error | null => {
    if (node.kind === "derived") {
      if (node.subs.size === 0) return null;
      const [value, error] = attemptSync(() => pull(node, resolving));
      if (error !== null) return error;
      if (Object.is(value, node.published)) return null;
      node.published = value;
    }

    return notify(node.subs);
  };

  const flush = (): void => {
    if (depth > 0 || flushing || queue.size === 0) return;
    flushing = true;
    let failure: Error | null = null;
    while (queue.size > 0) {
      for (const node of queue) {
        queue.delete(node);
        const error = publish(node);
        failure ??= error;
      }
      const error = notify(storeSubs);
      failure ??= error;
    }
    flushing = false;
    if (failure !== null) throw failure;
  };

  const subscribeTo = (rec: NodeRec, fn: () => void): Unsubscriber => {
    const observed = isObserved(rec);
    if (rec.kind === "derived" && rec.subs.size === 0) rec.published = pull(rec, resolving);
    const unsubscribe = subscribe(rec.subs, fn);
    if (!observed) attach(rec);

    return () => {
      unsubscribe();
      if (rec.kind === "derived" && rec.subs.size === 0) rec.published = undefined;
      detach(rec);
    };
  };

  const makeCell = <T>(initial: T): Cell<T> => {
    const rec: CellRec = {
      kind: "cell",
      version: 0,
      get: () => handle.get(),
      subs: new Set(),
      rev: new Set(),
    };
    const handle: Cell<T> = createCell(
      nextId++,
      initial,
      () => {
        rec.version++;
        if (rec.rev.size > 0) {
          const visited = new Set<NodeRec>();
          for (const child of rec.rev) enqueue(child, visited);
        }
        queue.add(rec);
        flush();
      },
      (fn) => subscribeTo(rec, fn)
    );
    handles.set(handle, rec);

    return handle;
  };

  const derive = <T, TArgs extends unknown[] = unknown[]>(
    deps: { [K in keyof TArgs]: Readable<TArgs[K]> },
    fn: (args: TArgs) => T
  ): Derived<T> => {
    const depRecs = deps.map((dep) => {
      const rec = handles.get(dep);
      if (!rec) throw new Error("derive: dependency belongs to another store");

      return rec;
    });
    const rec: DerivedRec = {
      kind: "derived",
      version: 0,
      subs: new Set(),
      rev: new Set(),
      deps: depRecs,
      compute: (args) => fn(args as TArgs),
      cached: undefined,
      published: undefined,
      hasValue: false,
      depVersions: depRecs.map(() => -1),
      scratch: depRecs.map(() => undefined),
    };
    const handle: Derived<T> = {
      get: () => pull(rec, resolving) as T,
      subscribe: (fn) => subscribeTo(rec, fn),
    };
    nextId++;
    handles.set(handle, rec);

    return handle;
  };

  return {
    cell: makeCell,
    atom: <T>(key: string, initial: T): Cell<T> => {
      const existing = atoms.get(key);
      if (existing) return existing as Cell<T>;
      const created = makeCell(initial);
      atoms.set(key, created as Cell<unknown>);

      return created;
    },
    derive,
    batch: (fn) => {
      depth++;
      const [, error] = attemptSync(fn);
      depth--;
      const [, flushError] = attemptSync(flush);
      if (error !== null) throw error;
      if (flushError !== null) throw flushError;
    },
    snapshot: () => Object.fromEntries([...atoms].map(([key, handle]) => [key, handle.get()])),
    subscribeAll: (fn) => subscribe(storeSubs, fn),
  };
}
