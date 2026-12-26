export type Unsubscriber = () => void;

export interface Cell<T> extends Readable<T> {
  readonly id: number;
  set: (value: T) => void;
  update: (fn: (prev: T) => T) => void;
}

export type Derived<T> = Readable<T>;

export interface Readable<T> {
  get: () => T;
  subscribe: (fn: () => void) => Unsubscriber;
}

export interface SignalStore {
  cell: <T>(initial: T) => Cell<T>;
  atom: <T>(key: string, initial: T) => Cell<T>;
  derive: <T, TArgs extends unknown[] = unknown[]>(
    deps: { [K in keyof TArgs]: Readable<TArgs[K]> },
    fn: (args: TArgs) => T
  ) => Derived<T>;
  batch: (fn: () => void) => void;
  snapshot: () => Record<string, unknown>;
  subscribeAll: (fn: () => void) => Unsubscriber;
}
