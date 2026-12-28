export type RecordCell<T> = {
  get: () => Record<string, T>;
  subscribe: (listener: () => void) => () => void;
};
