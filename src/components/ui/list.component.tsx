import type { ListProps } from "@/types/core/ui";

export function List<T>({ items, as: Container = "ul", className, children }: ListProps<T>) {
  if (!items.length) return null;

  return <Container className={className}>{items.map(children)}</Container>;
}
