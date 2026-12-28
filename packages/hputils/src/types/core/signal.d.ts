export type Unsubscriber = () => void;

export interface Cell<T> extends Readable<T> {
  readonly id: number;
  /** Writes a snapshot and publishes changes outside a batch. Unchanged values use Object.is equality. */
  set: (value: T) => void;
  /** Computes the next snapshot synchronously from the current value. */
  update: (fn: (prev: T) => T) => void;
  /** Restores the initial snapshot through the normal publication path. */
  reset: () => void;
}

export type Derived<T> = Readable<T>;

export interface Readable<T> {
  /** Reads the latest snapshot. Reading a derived value may run its computation. */
  get: () => T;
  /** Listens for changes and returns an unsubscribe function. */
  subscribe: (fn: () => void) => Unsubscriber;
}

export interface AtomFamily<Key, T> {
  (key: Key): Cell<T>;
  /** Forgets the key. Existing handles remain usable and independent of later lookups. */
  remove: (key: Key) => boolean;
}

export type AtomKey<Atoms> = Extract<keyof Atoms, string>;
export type AtomEntry<Atoms> = {
  [Key in AtomKey<Atoms>]: [key: Key, initial: Atoms[Key]];
}[AtomKey<Atoms>];
export type AtomCell<Atoms, Key extends AtomKey<Atoms>> =
  Key extends AtomKey<Atoms> ? Cell<Atoms[Key]> : never;
export type SignalAtom<Atoms extends object> = [AtomKey<Atoms>] extends [never]
  ? <T>(key: string, initial: T) => Cell<T>
  : <Key extends AtomKey<Atoms>>(
      ...entry: [key: Key, initial: NoInfer<Atoms[Key]>] & AtomEntry<Atoms>
    ) => AtomCell<Atoms, Key>;
export type SignalSnapshot<Atoms extends object> = [AtomKey<Atoms>] extends [never]
  ? () => Record<string, unknown>
  : () => Partial<Atoms>;

export interface SignalStore<Atoms extends object = Record<never, never>> {
  /** Creates an independently writable, unkeyed value in this store. */
  cell: <T>(initial: T) => Cell<T>;
  /** Reuses a cell by its declared key. Only the first call uses the initial value. */
  atom: SignalAtom<Atoms>;
  /** Creates an independently keyed collection of cells with explicit removal. */
  atomFamily: <Key, T>(initial: (key: Key) => T) => AtomFamily<Key, T>;
  /**
   * Computes a value from a tuple of handles owned by this store.
   * @param deps Dependencies in the order received by the computation.
   * @param fn Produces the latest derived snapshot.
   * @throws If a dependency belongs to a different store.
   */
  derive: <T, TArgs extends unknown[] = unknown[]>(
    deps: { [K in keyof TArgs]: Readable<TArgs[K]> },
    fn: (args: TArgs) => T,
  ) => Derived<T>;
  /** Lazily computes a pure value from the same-store handles read during the callback. */
  computed: <T>(fn: () => T) => Derived<T>;
  /** Runs immediately and after changes to tracked values. Cleanup runs before reruns and disposal. */
  effect: (fn: () => void | Unsubscriber) => Unsubscriber;
  /** Executes a callback without tracking its direct reads for the surrounding computation. */
  untrack: <T>(fn: () => T) => T;
  /** Listens for future transitions to direct or transitive observation of a same-store handle. */
  onObserved: (handle: Readable<unknown>, fn: () => void) => Unsubscriber;
  /** Listens for future transitions to having no observers of a same-store handle. */
  onUnobserved: (handle: Readable<unknown>, fn: () => void) => Unsubscriber;
  /**
   * Runs work synchronously and publishes queued changes after the outermost batch.
   * @throws The callback's error, or the first publication error if the callback succeeds.
   */
  batch: <T>(fn: () => T) => T;
  /** Returns the current values of keyed atoms. */
  snapshot: SignalSnapshot<Atoms>;
  /** Listens for store publication and returns an unsubscribe function. */
  subscribeAll: (fn: () => void) => Unsubscriber;
}
