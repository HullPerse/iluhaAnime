import type { RelativeRowNumber, TreeArrowResult, TreeRow } from "@/types/core/treeArrow";

function parentOf(rows: readonly TreeRow[], index: number): TreeRow | null {
  const row = rows[index];

  if (!row) return null;

  for (let previous = index - 1; previous >= 0; previous -= 1) {
    const candidate = rows[previous];

    if (candidate && candidate.depth < row.depth) return candidate;
  }

  return null;
}

export function resolveTreeArrow(
  rows: readonly TreeRow[],
  focusedPath: string,
  direction: "left" | "right"
): TreeArrowResult {
  const index = treeRowIndex(rows, focusedPath);

  if (index === undefined) return null;
  const row = rows[index];

  if (!row) return null;

  if (direction === "right") {
    if (row.kind === "file") return null;

    if (!row.expanded) return { kind: "toggle", path: row.path };
    const child = rows[index + 1];

    return child && child.depth > row.depth ? { kind: "focus", path: child.path } : null;
  }

  if (row.kind === "folder" && row.expanded) return { kind: "toggle", path: row.path };
  const parent = parentOf(rows, index);

  return parent ? { kind: "focus", path: parent.path } : null;
}

export function resolveTreeMove(
  rows: readonly TreeRow[],
  focusedPath: string,
  delta: number
): string | null {
  if (rows.length === 0) return null;
  const index = treeRowIndex(rows, focusedPath);

  if (index === undefined) return null;
  const next = Math.min(rows.length - 1, Math.max(0, index + delta));
  const row = rows[next];

  return row ? row.path : null;
}

function parentDirname(path: string): string {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));

  return cut < 0 ? "" : path.slice(0, cut);
}

type RowPosition = { index: number; siblingIndex: number; scope: string };

const rowPositions = new WeakMap<readonly TreeRow[], ReadonlyMap<string, RowPosition>>();

function indexTreeRows(rows: readonly TreeRow[]): ReadonlyMap<string, RowPosition> {
  const cached = rowPositions.get(rows);

  if (cached) return cached;
  const positions = new Map<string, RowPosition>();
  const counts = new Map<string, number>();

  rows.forEach((row, index) => {
    const scope = row.parent ?? parentDirname(row.path);
    const siblingIndex = counts.get(scope) ?? 0;

    if (!positions.has(row.path)) positions.set(row.path, { index, siblingIndex, scope });
    counts.set(scope, siblingIndex + 1);
  });
  rowPositions.set(rows, positions);

  return positions;
}

/** Returns the index in the current flattened tree, including its optional header. */
export function treeRowIndex(rows: readonly TreeRow[], path: string): number | undefined {
  return indexTreeRows(rows).get(path)?.index;
}

export function relativeRowNumber(
  rows: readonly TreeRow[],
  anchorPath: string | null,
  rowPath: string
): RelativeRowNumber | null {
  const anchor = anchorPath ?? rows[0]?.path;

  if (!anchor) return null;
  const positions = indexTreeRows(rows);
  const anchorRow = positions.get(anchor);
  const row = positions.get(rowPath);

  if (!anchorRow || !row || row.scope !== anchorRow.scope) return null;
  const { siblingIndex: anchorIndex } = anchorRow;
  const { siblingIndex: rowIndex } = row;

  if (rowIndex === anchorIndex) return { label: anchorIndex + 1, current: true };

  return { label: Math.abs(rowIndex - anchorIndex), current: false };
}
