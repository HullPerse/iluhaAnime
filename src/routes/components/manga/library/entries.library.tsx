import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useRef, useState } from "react";

import type { LibraryCopy, MangaStatus } from "@/api/manga.api";
import { gridColumns } from "@/lib/core/ui/grid.columns.utils";
import { libraryStatusIndex } from "@/lib/manga/library.index.utils";
import { LibraryEntry } from "@/routes/components/manga/library/entry.library";

const STATIC_ENTRY_LIMIT = 100;
const INITIAL_LAYOUT = { columns: 1, gap: 0, rowHeight: 200, scrollMargin: 0 };

export function LibraryEntries({
  items,
  statuses,
  view,
  nsfw,
}: {
  items: readonly LibraryCopy[];
  statuses?: readonly MangaStatus[];
  view: "cards" | "list";
  nsfw: Record<string, boolean>;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const [layout, setLayout] = useState<typeof INITIAL_LAYOUT>(INITIAL_LAYOUT);
  const virtual = items.length > STATIC_ENTRY_LIMIT;
  const statusById = libraryStatusIndex(statuses);
  const { columns, gap, rowHeight, scrollMargin } = layout;

  const rows = useVirtualizer({
    enabled: virtual,
    count: Math.ceil(items.length / columns),
    getScrollElement: () => listRef.current?.closest<HTMLElement>("[data-scroll-root]") ?? null,
    estimateSize: () => rowHeight,
    gap,
    overscan: 3,
    scrollMargin,
  });

  useLayoutEffect(() => {
    const list = listRef.current;
    const scroller = list?.closest<HTMLElement>("[data-scroll-root]");

    if (!virtual || !list || !scroller) return;
    const update = () => {
      const nextColumns = view === "cards" ? gridColumns(list) : 1;
      const nextGap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
      const cardWidth = (list.clientWidth - nextGap * (nextColumns - 1)) / nextColumns;
      const nextHeight = view === "cards" ? Math.max(1, cardWidth * 1.5) : 68;
      const nextMargin =
        list.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop -
        scroller.clientTop;
      setLayout((current) =>
        current.columns === nextColumns &&
        current.gap === nextGap &&
        current.rowHeight === nextHeight &&
        Math.abs(current.scrollMargin - nextMargin) < 1
          ? current
          : { columns: nextColumns, gap: nextGap, rowHeight: nextHeight, scrollMargin: nextMargin },
      );
    };

    update();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(list);
    observer.observe(scroller);

    if (list.parentElement) observer.observe(list.parentElement);

    return () => observer.disconnect();
  }, [view, virtual]);

  useLayoutEffect(() => {
    if (virtual) rows.measure();
  }, [columns, rowHeight, rows, view, virtual]);

  const visible = rows.getVirtualItems();
  const first = visible[0];
  const last = visible.at(-1);
  const start = virtual ? (first?.index ?? 0) * columns : 0;
  const end = virtual ? ((last?.index ?? -1) + 1) * columns : items.length;
  const totalHeight = rows.getTotalSize();
  const paddingBlockStart = first ? Math.max(0, first.start - scrollMargin) : 0;
  const paddingBlockEnd = last ? Math.max(0, totalHeight - last.end + scrollMargin) : totalHeight;

  return (
    <ul
      ref={listRef}
      className={
        view === "cards"
          ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2"
          : "windows95-active-border bg-field divide-muted grid divide-y"
      }
      style={virtual ? { paddingBlockStart, paddingBlockEnd, overflowAnchor: "none" } : undefined}
    >
      {items.slice(start, end).map((item, index) => {
        const rowStart = virtual && index % columns === 0;

        return (
          <LibraryEntry
            key={item.id}
            item={item}
            view={view}
            nsfw={nsfw}
            status={statusById.get(item.status)}
            listItemProps={
              virtual
                ? {
                    "aria-posinset": start + index + 1,
                    "aria-setsize": items.length,
                    "data-index": rowStart ? Math.floor((start + index) / columns) : undefined,
                    ref: rowStart ? rows.measureElement : undefined,
                  }
                : undefined
            }
          />
        );
      })}
    </ul>
  );
}
