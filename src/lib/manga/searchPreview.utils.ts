export function isEmptySearchPreview(result: {
  isFetched: boolean;
  data?: { items: readonly unknown[] };
}): boolean {
  return result.isFetched && (result.data?.items.length ?? 0) === 0;
}
