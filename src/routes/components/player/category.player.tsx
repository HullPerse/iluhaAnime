import { useDroppable } from "@dnd-kit/core";
import { cn } from "cn";
import { useEffect, useMemo, useRef, useState } from "react";

import { normalizePlayerPath } from "@/lib/core/ui/visibility.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { categoryAtoms, renameCategory } from "@/store/category.store";
import { settingsAtoms } from "@/store/settings.store";
import type { FolderNode, TorrentFileInfo, TorrentInfo } from "@/types/torrent/torrent";

import { CategoryEntries } from "@/routes/components/player/category/entries.category";
import { CategoryHeader } from "@/routes/components/player/category/header.category";
import CategoryIconModal from "@/routes/components/player/category/icon.category";

function toggleExpandedEntry(prev: Set<string>, entryId: string): Set<string> {
  const next = new Set(prev);

  if (next.has(entryId)) {
    next.delete(entryId);
  } else {
    next.add(entryId);
  }

  return next;
}

function CategoryView({
  categoryId,
  onRemoveCategory,
  folderTrees,
  torrents,
  torrentFilesMap,
  onHideFolder,
  onHideTorrent,
}: {
  categoryId: string;
  onRemoveCategory: (id: string) => void;
  folderTrees: FolderNode[];
  torrents: TorrentInfo[];
  torrentFilesMap: Record<number, TorrentFileInfo[] | undefined>;
  onHideFolder?: (path: string) => void;
  onHideTorrent?: (infoHash: string) => void;
}) {
  const categories = useCell(categoryAtoms.categories);
  const category = categories.find((c) => c.id === categoryId);
  const entriesMap = useCell(categoryAtoms.entries);
  const entries = entriesMap[categoryId];

  const { setNodeRef, isOver } = useDroppable({ id: categoryId });
  const savedFolderPaths = useCell(settingsAtoms.savedFolderPaths);
  const savedRoots = useMemo<Map<string, string>>(
    () => new Map(savedFolderPaths.map((path) => [normalizePlayerPath(path), path])),
    [savedFolderPaths],
  );

  const collapsedIds = useCell(categoryAtoms.collapsedIds);
  const [open, setOpen] = useState<boolean>(() => !collapsedIds.includes(categoryId));
  const [editing, setEditing] = useState<boolean>(false);
  const [editIcon, setEditIcon] = useState<boolean>(false);
  const [editName, setEditName] = useState<string>("");
  const [expandedEntries, setExpandedEntries] = useState<Set<string>>(new Set());
  const renameRef = useRef<HTMLInputElement>(null);
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const audioExtensionsSet = useMemo<Set<string>>(
    () => new Set(audioExtensions),
    [audioExtensions],
  );
  const orderIndex = useMemo<Map<string, number>>(() => {
    const map = new Map<string, number>();
    (entries ?? []).forEach((entry, index) => map.set(entry.id, index));

    return map;
  }, [entries]);

  useEffect(() => {
    if (editing) {
      renameRef.current?.focus();
    }
  }, [editing]);

  if (!category) return null;
  const visibleEntries = (entries ?? [])
    .filter((entry) =>
      entry.type === "folder"
        ? folderTrees.some(
            (tree) =>
              normalizePlayerPath(tree.path) === normalizePlayerPath(entry.folderPath ?? ""),
          )
        : torrents.some((torrent) => torrent.info_hash === entry.infoHash),
    )
    .sort((a, b) => {
      if (a.type !== b.type) return a.type.localeCompare(b.type);

      return (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
    });
  const count = visibleEntries.length;

  const toggleEntry = (entryId: string) => {
    setExpandedEntries((prev) => toggleExpandedEntry(prev, entryId));
  };

  const handleStartEdit = () => {
    setEditName(category.name);
    setEditing(true);
  };

  const handleFinishEdit = () => {
    const trimmed = editName.trim();

    if (trimmed && trimmed !== category.name) {
      renameCategory(category.id, trimmed);
    }

    setEditing(false);
  };

  const handleEditIcon = () => setEditIcon(true);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "windows95-active-border bg-primary flex flex-col",
        isOver && "ring-highlight ring-2",
      )}
    >
      <CategoryHeader
        open={open}
        category={category}
        setOpen={setOpen}
        categoryId={categoryId}
        handleEditIcon={handleEditIcon}
        editing={editing}
        renameRef={renameRef}
        editName={editName}
        handleFinishEdit={handleFinishEdit}
        setEditing={setEditing}
        setEditName={setEditName}
        handleStartEdit={handleStartEdit}
        count={count}
        onRemoveCategory={onRemoveCategory}
      />
      <CategoryEntries
        open={open}
        visibleEntries={visibleEntries}
        expandedEntries={expandedEntries}
        savedRoots={savedRoots}
        toggleEntry={toggleEntry}
        category={category}
        folderTrees={folderTrees}
        torrents={torrents}
        torrentFilesMap={torrentFilesMap}
        onHideFolder={onHideFolder}
        onHideTorrent={onHideTorrent}
        audioExtensionsSet={audioExtensionsSet}
      />
      {editIcon && <CategoryIconModal id={categoryId} handleClose={() => setEditIcon(false)} />}
    </div>
  );
}

export default CategoryView;
