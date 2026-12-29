import { normalizePlayerPath } from "@/lib/core/ui/visibility.utils";
import type { CategoryEntriesProps } from "@/types/ui/player/category";

import { CategoryEntryRow } from "@/routes/components/player/category/row.category";

export function CategoryEntries({
  open,
  visibleEntries,
  expandedEntries,
  savedRoots,
  toggleEntry,
  category,
  folderTrees,
  torrents,
  torrentFilesMap,
  onHideFolder,
  onHideTorrent,
  audioExtensionsSet,
}: CategoryEntriesProps) {
  if (!open || visibleEntries.length === 0) return null;

  return (
    <section className="flex flex-col gap-0.5 px-1 pb-1">
      {visibleEntries.map((entry) => (
        <CategoryEntryRow
          key={entry.id}
          entry={entry}
          expanded={expandedEntries.has(entry.id)}
          savedFolder={
            entry.type === "folder" && entry.folderPath
              ? savedRoots.get(normalizePlayerPath(entry.folderPath))
              : undefined
          }
          toggleEntry={toggleEntry}
          category={category}
          folderTrees={folderTrees}
          torrents={torrents}
          torrentFilesMap={torrentFilesMap}
          onHideFolder={onHideFolder}
          onHideTorrent={onHideTorrent}
          audioExtensionsSet={audioExtensionsSet}
        />
      ))}
    </section>
  );
}
