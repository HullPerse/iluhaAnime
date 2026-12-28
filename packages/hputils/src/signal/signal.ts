import { attemptSync } from "../attempt/attempt.ts";
import { createCell, createSubscribers, subscribe } from "./cell.utils.ts";
import { createPublisher } from "./publication.utils.ts";
import type { CellRec, DerivedRec, NodeRec } from "../types/core/graph.d.ts";
import type {
  AtomFamily,
  AtomCell,
  AtomEntry,
  AtomKey,
  Cell,
  Derived,
  Readable,
  SignalAtom,
  SignalSnapshot,
  SignalStore,
  Unsubscriber,
} from "../types/core/signal.d.ts";

/**
 * Creates an isolated graph for cells, derived values and batched updates.
 * @returns A store whose derived nodes retain upstream subscriptions only while observed.
 * @example
 * const store = createSignalStore<{ count: number }>();
 * const count = store.atom("count", 0);
 * const doubled = store.computed(() => count.get() * 2);
 * store.batch(() => count.set(2));
 * doubled.get(); // 4
 */
export function createSignalStore<
  Atoms extends object = Record<never, never>,
>(): SignalStore<Atoms> {
  let nextId = 0;
  const publisher = createPublisher();
  const { graph, batch, subscribeTo } = publisher;
  const handles = new WeakMap<Readable<unknown>, NodeRec>();
  const atoms = new Map<string, Cell<unknown>>();

  const makeCell = <T>(initial: T): Cell<T> => {
    const raw = createCell(
      nextId++,
      initial,
      () => publisher.changed(rec),
      (fn) => subscribeTo(rec, fn),
    );
    const rec: CellRec = {
      kind: "cell",
      version: 0,
      get: raw.get,
      subs: createSubscribers(),
      rev: new Set(),
      observed: false,
    };
    const handle: Cell<T> = {
      ...raw,
      get: () => {
        graph.track(rec);

        return raw.get();
      },
    };
    handles.set(handle, rec);

    return handle;
  };

  const resolve = (handle: Readable<unknown>): NodeRec => {
    const rec = handles.get(handle);
    if (!rec) throw new Error("signal dependency belongs to another store");

    return rec;
  };

  const makeDerived = <T>(
    deps: NodeRec[],
    compute: (args: unknown[]) => T,
    dynamic: boolean,
  ): Derived<T> => {
    const rec: DerivedRec = {
      kind: "derived",
      version: 0,
      subs: createSubscribers(),
      rev: new Set(),
      observed: false,
      deps,
      compute,
      dynamic,
      state: "dirty",
      checked: -1,
      cursor: 0,
      resolving: false,
      stale: true,
      failed: false,
      cached: undefined,
      published: undefined,
      hasValue: false,
      depVersions: deps.map(() => -1),
      scratch: deps.map(() => undefined),
    };
    const handle: Derived<T> = {
      get: () => {
        const value = graph.read(rec);
        publisher.flushPending();

        return value as T;
      },
      subscribe: (fn) => subscribeTo(rec, fn),
    };
    nextId++;
    handles.set(handle, rec);

    return handle;
  };

  const computed = <T>(fn: () => T): Derived<T> => makeDerived([], fn, true);

  const atom = <Key extends AtomKey<Atoms>>(
    ...[key, initial]: [Key, NoInfer<Atoms[Key]>] & AtomEntry<Atoms>
  ): AtomCell<Atoms, Key> => {
    const existing = atoms.get(key);
    if (existing) return existing as AtomCell<Atoms, Key>;
    const created = makeCell(initial);
    atoms.set(key, created as Cell<unknown>);

    return created as AtomCell<Atoms, Key>;
  };

  const atomFamily = <Key, T>(initial: (key: Key) => T): AtomFamily<Key, T> => {
    const cells = new Map<Key, Cell<T>>();
    const lookup = (key: Key): Cell<T> => {
      const existing = cells.get(key);
      if (existing) return existing;
      const created = makeCell(initial(key));
      cells.set(key, created);

      return created;
    };

    return Object.assign(lookup, { remove: (key: Key) => cells.delete(key) });
  };

  return {
    cell: makeCell,
    atom: atom as SignalAtom<Atoms>,
    atomFamily,
    derive: (deps, fn) =>
      makeDerived(deps.map(resolve), (args) => fn(args as Parameters<typeof fn>[0]), false),
    computed,
    effect: (fn) => subscribeEffect(publisher, computed, resolve, fn),
    untrack: graph.untrack,
    onObserved: (handle, fn) => subscribe((resolve(handle).onObserved ??= createSubscribers()), fn),
    onUnobserved: (handle, fn) =>
      subscribe((resolve(handle).onUnobserved ??= createSubscribers()), fn),
    batch,
    snapshot: (() =>
      Object.fromEntries(
        [...atoms].map(([key, handle]) => [key, handle.get()]),
      )) as SignalSnapshot<Atoms>,
    subscribeAll: publisher.subscribeAll,
  };
}

function subscribeEffect(
  publisher: ReturnType<typeof createPublisher>,
  computed: SignalStore["computed"],
  resolve: (handle: Readable<unknown>) => NodeRec,
  fn: () => void | Unsubscriber,
): Unsubscriber {
  const { graph, batch } = publisher;
  let cleanup: void | Unsubscriber;
  let off: Unsubscriber | undefined;
  let active = true;
  let lastFlush = -1;
  let runs = 0;
  const clear = () => {
    const previous = cleanup;
    cleanup = undefined;
    if (previous) graph.untrack(previous);
  };
  const value = computed(() => {
    const flushId = publisher.getFlushId();
    if (lastFlush !== flushId) {
      lastFlush = flushId;
      runs = 0;
    }
    if (++runs > 100) throw new Error("signal effect did not settle");
    clear();
    const next = fn();
    if (active) cleanup = next;
    else if (next) graph.untrack(next);
  });
  const dispose = () =>
    batch(() => {
      if (!active) return;
      active = false;
      const unsubscribe = off;
      off = undefined;
      try {
        if (unsubscribe) unsubscribe();
      } finally {
        clear();
      }
    });
  const [, error] = attemptSync(() =>
    batch(() => {
      off = value.subscribe(() => {});
      const node = resolve(value);
      if (node.kind === "derived" && node.state === "pending") publisher.schedule(node);
    }),
  );
  if (error !== null) {
    attemptSync(dispose);
    throw error;
  }

  return dispose;
}

/**
 * Selects a stable snapshot from a readable and publishes only when the selection changes.
 * @param equals Compares selections. Defaults to Object.is.
 */
export function select<T, Value>(
  source: Readable<T>,
  selector: (value: T) => Value,
  equals: (previous: Value, next: Value) => boolean = Object.is,
): Derived<Value> {
  let cache: { source: T; selection: Value } | undefined;
  const get = (): Value => {
    const value = source.get();
    if (cache && Object.is(cache.source, value)) return cache.selection;
    const next = selector(value);
    const selection = cache && equals(cache.selection, next) ? cache.selection : next;
    cache = { source: value, selection };

    return selection;
  };

  return {
    get,
    subscribe: (fn) => {
      let published = get();

      return source.subscribe(() => {
        const next = get();
        if (Object.is(next, published)) return;
        published = next;
        fn();
      });
    },
  };
}
