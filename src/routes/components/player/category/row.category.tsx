import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ChevronUp, EyeOff, RefreshCw, X } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { torrentFilesKey } from "@/hooks/torrent/queries.hook";
import { normalizePlayerPath } from "@/lib/core/ui/visibility.utils";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { moveCategoryEntry, removeCategoryEntry } from "@/store/category.store";
import type { CategoryEntryRowProps } from "@/types/ui/player/category";

import { CategoryEntryBody } from "@/routes/components/player/category/body.category";
import SavedFolderDrop from "@/routes/components/player/draggable/saved.folder.drop.draggable";

export function CategoryEntryRow({
  entry,
  expanded,
  savedFolder,
  toggleEntry,
  category,
  folderTrees,
  torrents,
  torrentFilesMap,
  onHideFolder,
  onHideTorrent,
  audioExtensionsSet,
}: CategoryEntryRowProps) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const tree =
    entry.type === "folder"
      ? folderTrees.find(
          (candidate) =>
            normalizePlayerPath(candidate.path) === normalizePlayerPath(entry.folderPath ?? ""),
        )
      : undefined;
  const torrent =
    entry.type === "torrent"
      ? torrents.find((candidate) => candidate.info_hash === entry.infoHash)
      : undefined;

  return (
    <div className="flex flex-col">
      <SavedFolderDrop
        path={savedFolder}
        className="windows95-text flex items-center gap-1 px-1 py-0.5 select-none"
      >
        <Button
          variant="bare"
          size="none"
          aria-expanded={expanded}
          aria-label={entry.name}
          className="windows95-text hover:bg-surface focus-visible:outline-text flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
          onClick={() => toggleEntry(entry.id)}
        >
          {expanded ? (
            <ChevronDown className="size-3 shrink-0" />
          ) : (
            <ChevronRight className="size-3 shrink-0" />
          )}
          <ImageComponent
            src={
              entry.type === "folder" ? "/images/w2k_folder_closed.ico" : "/images/w2k_floppy.ico"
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
      {expanded && (
        <CategoryEntryBody
          entry={entry}
          tree={tree}
          torrent={torrent}
          torrentFilesMap={torrentFilesMap}
          onHideFolder={onHideFolder}
          audioExtensionsSet={audioExtensionsSet}
        />
      )}
    </div>
  );
}
