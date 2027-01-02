export type HeapComparator<T> = (left: T, right: T) => number;

export interface HeapQueue<T> {
  readonly size: number;
  push: (value: T) => void;
  pop: () => T | undefined;
  peek: () => T | undefined;
}
