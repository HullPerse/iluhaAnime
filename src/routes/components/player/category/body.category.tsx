import type { CategoryBodyProps } from "@/types/ui/player/category";

import { TorrentCategoryEntry } from "@/routes/components/player/category/entry.category";
import FolderView from "@/routes/components/player/folder.player";

export function CategoryEntryBody({
  entry,
  tree,
  torrent,
  torrentFilesMap,
  onHideFolder,
  audioExtensionsSet,
}: CategoryBodyProps) {
  return (
    <div className="pl-4">
      {entry.type === "folder"
        ? tree && (
            <FolderView
              node={tree}
              depth={0}
              searchQuery=""
              onHide={onHideFolder}
              disabledExtensions={audioExtensionsSet}
              hideRoot
            />
          )
        : torrent && <TorrentCategoryEntry tor={torrent} torrentFilesMap={torrentFilesMap} />}
    </div>
  );
}
