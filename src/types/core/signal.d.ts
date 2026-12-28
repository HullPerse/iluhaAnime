export type Unsubscriber = () => void;

export interface Cell<T> extends Readable<T> {
  readonly id: number;
  set: (value: T) => void;
  update: (fn: (prev: T) => T) => void;
  reset: () => void;
}

export type Derived<T> = Readable<T>;

export interface Readable<T> {
  get: () => T;
  subscribe: (fn: () => void) => Unsubscriber;
}

export interface AtomFamily<Key, T> {
  (key: Key): Cell<T>;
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
  cell: <T>(initial: T) => Cell<T>;
  atom: SignalAtom<Atoms>;
  atomFamily: <Key, T>(initial: (key: Key) => T) => AtomFamily<Key, T>;
  derive: <T, TArgs extends unknown[] = unknown[]>(
    deps: { [K in keyof TArgs]: Readable<TArgs[K]> },
    fn: (args: TArgs) => T,
  ) => Derived<T>;
  computed: <T>(fn: () => T) => Derived<T>;
  effect: (fn: () => void | Unsubscriber) => Unsubscriber;
  untrack: <T>(fn: () => T) => T;
  onObserved: (handle: Readable<unknown>, fn: () => void) => Unsubscriber;
  onUnobserved: (handle: Readable<unknown>, fn: () => void) => Unsubscriber;
  batch: <T>(fn: () => T) => T;
  snapshot: SignalSnapshot<Atoms>;
  subscribeAll: (fn: () => void) => Unsubscriber;
}
