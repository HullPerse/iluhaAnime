import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";

import type { Anime } from "@/types/torrent/torrent";
import SearchResultItem from "@/routes/components/search/default/result.search";

const ROW_ESTIMATE = 208;
const ROW_OVERSCAN = 4;

export function SearchResultList({
  items,
  source,
  loadingMagnet,
  onCopyMagnet,
  onOpenMagnet,
  onDownload,
  onOpenLink,
  onOpenDetails,
}: {
  items: readonly Anime[];
  source: string;
  loadingMagnet: Record<string, boolean>;
  onCopyMagnet: (item: Anime) => void;
  onOpenMagnet: (item: Anime) => void;
  onDownload: (item: Anime) => void;
  onOpenLink: (item: Anime) => void;
  onOpenDetails: (item: Anime) => void;
}) {
  const scrollRef = useRef<HTMLElement>(null);
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (index) => `${items[index]?.link ?? ""}-${index}`,
    estimateSize: () => ROW_ESTIMATE,
    overscan: ROW_OVERSCAN,
  });
  const virtualItems = virtualizer.getVirtualItems();

  return (
    <section
      ref={scrollRef}
      data-scroll-root
      className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto p-0.5"
    >
      <div className="relative w-full shrink-0" style={{ height: virtualizer.getTotalSize() }}>
        {virtualItems.map((virtualRow) => {
          const item = items[virtualRow.index];

          if (!item) return null;

          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={(element) => {
                if (element) virtualizer.measureElement(element);
              }}
              className="absolute top-0 left-0 w-full pb-1"
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              <SearchResultItem
                item={item}
                source={source}
                busy={loadingMagnet[item.link] ?? false}
                onCopyMagnet={onCopyMagnet}
                onOpenMagnet={onOpenMagnet}
                onDownload={onDownload}
                onOpenLink={onOpenLink}
                onOpenDetails={onOpenDetails}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
