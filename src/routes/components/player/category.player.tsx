import type { MouseEvent as ReactMouseEvent } from "react";
import { useDroppable } from "@dnd-kit/core";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ChevronDown, ChevronRight, ChevronUp, EyeOff, RefreshCw, X } from "lucide-react";
import { useState, useEffect, useRef, useMemo } from "react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { torrentFilesKey } from "@/hooks/torrent/queries.hook";
import { normalizePlayerPath } from "@/lib/core/ui/visibility.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import {
  categoryAtoms,
  moveCategoryEntry,
  removeCategoryEntry,
  renameCategory,
  setCategoryCollapsed,
} from "@/store/category.store";
import { settingsAtoms } from "@/store/settings.store";
import type { TorrentInfo, TorrentFileInfo, FolderNode } from "@/types/torrent/torrent";

import { TorrentCategoryEntry } from "@/routes/components/player/category/entry.category";
import CategoryIconModal from "@/routes/components/player/category/icon.category";
import SavedFolderDrop from "@/routes/components/player/draggable/saved.folder.drop.draggable";
import FolderView from "@/routes/components/player/folder.player";

const handleStopPropagation: (e: ReactMouseEvent<HTMLInputElement, MouseEvent>) => void = (e) =>
  e.stopPropagation();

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
  const queryClient = useQueryClient();
  const categories = useCell(categoryAtoms.categories);
  const category = categories.find((c) => c.id === categoryId);
  const entriesMap = useCell(categoryAtoms.entries);
  const entries = entriesMap[categoryId];
  const { t } = useI18n();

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

  const renderFolderEntry = (entry: (typeof entries)[0]) => {
    const tree = folderTrees.find(
      (candidate) =>
        normalizePlayerPath(candidate.path) === normalizePlayerPath(entry.folderPath ?? ""),
    );

    if (!tree) return null;

    return (
      <FolderView
        node={tree}
        depth={0}
        searchQuery=""
        onHide={onHideFolder}
        disabledExtensions={audioExtensionsSet}
        hideRoot
      />
    );
  };

  const renderTorrentEntry = (entry: (typeof entries)[0]) => {
    const tor = torrents.find((t) => t.info_hash === entry.infoHash);

    if (!tor) return null;

    return <TorrentCategoryEntry tor={tor} torrentFilesMap={torrentFilesMap} />;
  };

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
      <renderParts.part1
        t={t}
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

      <renderParts.part2
        open={open}
        visibleEntries={visibleEntries}
        orderIndex={orderIndex}
        expandedEntries={expandedEntries}
        savedRoots={savedRoots}
        toggleEntry={toggleEntry}
        onHideTorrent={onHideTorrent}
        t={t}
        queryClient={queryClient}
        category={category}
        renderFolderEntry={renderFolderEntry}
        renderTorrentEntry={renderTorrentEntry}
      />

      <renderParts.part3 editIcon={editIcon} categoryId={categoryId} setEditIcon={setEditIcon} />
    </div>
  );
}

export default CategoryView;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };

function toggleExpandedEntry(prev: Set<string>, entryId: string): Set<string> {
  const next = new Set(prev);

  if (next.has(entryId)) {
    next.delete(entryId);
  } else {
    next.add(entryId);
  }

  return next;
}

function renderPart1({
  t,
  open,
  category,
  setOpen,
  categoryId,
  handleEditIcon,
  editing,
  renameRef,
  editName,
  handleFinishEdit,
  setEditing,
  setEditName,
  handleStartEdit,
  count,
  onRemoveCategory,
}: {
  t: ReturnType<typeof useI18n>["t"];
  open: boolean;
  category: import("@/types/core/category").Category;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  categoryId: string;
  handleEditIcon: () => void;
  editing: boolean;
  renameRef: React.RefObject<HTMLInputElement | null>;
  editName: string;
  handleFinishEdit: () => void;
  setEditing: React.Dispatch<React.SetStateAction<boolean>>;
  setEditName: React.Dispatch<React.SetStateAction<string>>;
  handleStartEdit: () => void;
  count: number;
  onRemoveCategory: (id: string) => void;
}) {
  return (
    <section className="windows95-text flex w-full items-center gap-1 px-0.5 py-0.5 text-left select-none">
      <Button
        variant="bare"
        size="none"
        aria-expanded={open}
        aria-label={category.name}
        className="windows95-text hover:bg-surface focus-visible:outline-text flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
        onClick={() => {
          const next = !open;
          setOpen(next);
          setCategoryCollapsed(categoryId, !next);
        }}
      >
        {open ? (
          <ChevronDown className="size-3 shrink-0" />
        ) : (
          <ChevronRight className="size-3 shrink-0" />
        )}
      </Button>
      <Button
        variant="bare"
        size="none"
        hint={t("player.category.change.icon")}
        className="shrink-0 cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          handleEditIcon();
        }}
      >
        <ImageComponent src={`/images/${category.icon}`} alt="" className="border-surface size-4" />
      </Button>
      {editing ? (
        <Input
          ref={renameRef}
          className="h-5 min-w-0 flex-1 text-xs"
          aria-label={t("player.category.rename")}
          value={editName}
          onClick={handleStopPropagation}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;

            if (e.key === "Enter") handleFinishEdit();

            if (e.key === "Escape") setEditing(false);
          }}
          onBlur={handleFinishEdit}
          onChange={(e) => setEditName(e.target.value)}
        />
      ) : (
        <Button
          variant="bare"
          size="none"
          type="button"
          className="w-fit truncate text-left select-none"
          title={category.name}
          onClick={(e) => {
            e.stopPropagation();
            handleStartEdit();
          }}
        >
          {category.name}
        </Button>
      )}
      <span className="text-hint ml-auto text-xs whitespace-nowrap select-none">{count}</span>
      <Button
        size="icon"
        className="size-5"
        hint={t("player.category.remove")}
        onClick={(e) => {
          e.stopPropagation();
          onRemoveCategory(category.id);
        }}
      >
        <X className="size-4" />
      </Button>
    </section>
  );
}

function renderPart2({
  open,
  visibleEntries,
  orderIndex,
  expandedEntries,
  savedRoots,
  toggleEntry,
  onHideTorrent,
  t,
  queryClient,
  category,
  renderFolderEntry,
  renderTorrentEntry,
}: {
  open: boolean;
  visibleEntries: import("@/types/core/category").CategoryEntry[];
  orderIndex: Map<string, number>;
  expandedEntries: Set<string>;
  savedRoots: Map<string, string>;
  toggleEntry: (entryId: string) => void;
  onHideTorrent: ((infoHash: string) => void) | undefined;
  t: ReturnType<typeof useI18n>["t"];
  queryClient: import("../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB")._;
  category: import("@/types/core/category").Category;
  renderFolderEntry: (
    entry: import("@/types/core/category").CategoryEntry,
  ) => React.JSX.Element | null;
  renderTorrentEntry: (
    entry: import("@/types/core/category").CategoryEntry,
  ) => React.JSX.Element | null;
}) {
  return (
    open &&
    visibleEntries.length > 0 && (
      <section className="flex flex-col gap-0.5 px-1 pb-1">
        {[...visibleEntries]
          .sort((a, b) => {
            if (a.type !== b.type) return a.type.localeCompare(b.type);

            return (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
          })
          .map((entry) => {
            const entryExpanded = expandedEntries.has(entry.id);
            const savedFolder =
              entry.type === "folder" && entry.folderPath
                ? savedRoots.get(normalizePlayerPath(entry.folderPath))
                : undefined;

            return (
              <div key={entry.id} className="flex flex-col">
                <SavedFolderDrop
                  path={savedFolder}
                  className="windows95-text flex items-center gap-1 px-1 py-0.5 select-none"
                >
                  <Button
                    variant="bare"
                    size="none"
                    aria-expanded={entryExpanded}
                    aria-label={entry.name}
                    className="windows95-text hover:bg-surface focus-visible:outline-text flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
                    onClick={() => toggleEntry(entry.id)}
                  >
                    {entryExpanded ? (
                      <ChevronDown className="size-3 shrink-0" />
                    ) : (
                      <ChevronRight className="size-3 shrink-0" />
                    )}
                    <ImageComponent
                      src={
                        entry.type === "folder"
                          ? "/images/w2k_folder_closed.ico"
                          : "/images/w2k_floppy.ico"
                      }
                      alt=""
                      className="size-4 shrink-0"
                    />
                    <span className="truncate text-xs" title={entry.name}>
                      {entry.name}
                    </span>
                  </Button>
                  {entry.totalBytes != null && (
                    <span className="text-hint text-xs whitespace-nowrap">
                      {formatBytes(entry.totalBytes)}
                    </span>
                  )}
                  {entry.type === "torrent" && entry.infoHash && onHideTorrent && (
                    <Button
                      size="icon"
                      className="size-4"
                      hint={t("player.visibility.hide")}
                      onClick={(e) => {
                        e.stopPropagation();

                        if (entry.infoHash) onHideTorrent(entry.infoHash);
                      }}
                    >
                      <EyeOff className="size-3" />
                    </Button>
                  )}
                  {entry.type === "torrent" && entry.torrentId != null && (
                    <Button
                      size="icon"
                      className="size-4"
                      hint={t("player.category.refresh")}
                      onClick={(e) => {
                        e.stopPropagation();

                        if (entry.torrentId != null) {
                          queryClient.invalidateQueries({
                            queryKey: torrentFilesKey(entry.torrentId),
                          });
                          queryClient.invalidateQueries({
                            queryKey: torrentFilesKey(entry.torrentId, true),
                          });
                        }
                      }}
                    >
                      <RefreshCw className="size-3" />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    className="size-4"
                    hint={t("player.category.move.up")}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveCategoryEntry(category.id, entry.id, -1);
                    }}
                  >
                    <ChevronUp className="size-3" />
                  </Button>
                  <Button
                    size="icon"
                    className="size-4"
                    hint={t("player.category.move.down")}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveCategoryEntry(category.id, entry.id, 1);
                    }}
                  >
                    <ChevronDown className="size-3" />
                  </Button>
                  <Button
                    size="icon"
                    className="size-4"
                    hint={t("player.category.remove.entry")}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeCategoryEntry(category.id, entry.id);
                    }}
                  >
                    <X className="size-3" />
                  </Button>
                </SavedFolderDrop>
                {entryExpanded && (
                  <div className="pl-4">
                    {entry.type === "folder" ? renderFolderEntry(entry) : renderTorrentEntry(entry)}
                  </div>
                )}
              </div>
            );
          })}
      </section>
    )
  );
}

function renderPart3({
  editIcon,
  categoryId,
  setEditIcon,
}: {
  editIcon: boolean;
  categoryId: string;
  setEditIcon: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return editIcon && <CategoryIconModal id={categoryId} handleClose={() => setEditIcon(false)} />;
}
