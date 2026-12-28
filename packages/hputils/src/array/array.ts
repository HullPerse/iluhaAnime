/** Drops later items with an id that already appeared, keeping input order. */
export function uniqueById<T>(items: T[], idOf: (item: T) => number): T[] {
  const seen = new Set<number>();

  return items.filter((item) => {
    const id = idOf(item);
    if (seen.has(id)) return false;
    seen.add(id);

    return true;
  });
}

/** Moves an item to another index; returns the input when either index is out of range. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const condition = from === to || from < 0 || to < 0 || from >= items.length || to >= items.length;

  if (condition) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);

  return next;
}
