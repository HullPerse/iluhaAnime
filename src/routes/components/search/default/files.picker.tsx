import { formatBytes } from "@hullperse/hp_utils/bytes";

import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import type { useI18n } from "@/hooks/i18n.hook";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { torrentFileIcon } from "@/lib/core/ui/file.icon.utils";
import { groupFilesByDirectory } from "@/lib/torrent/torrent.tree.utils";
import type { FileOrder, PickerTorrent } from "@/types/torrent/torrent";

function PickerFiles({
  t,
  allSelected,
  handleToggleAll,
  selected,
  torrent,
  selectedSize,
  totalSize,
  fileOrder,
  toggleFolder,
  conflictingFiles,
  toggleFile,
  parseTitlesSearch,
}: {
  t: ReturnType<typeof useI18n>["t"];
  allSelected: boolean;
  handleToggleAll: () => void;
  selected: Set<number>;
  torrent: PickerTorrent | null;
  selectedSize: number;
  totalSize: number;
  fileOrder: FileOrder;
  toggleFolder: (indices: number[]) => void;
  conflictingFiles: Set<string>;
  toggleFile: (index: number) => void;
  parseTitlesSearch: boolean;
}) {
  return (
    <div className="windows95-border flex h-64 w-full flex-col">
      <label className="windows95-text bg-primary border-b-muted flex cursor-pointer items-center gap-1 border-b px-1 py-0.5 select-none">
        <Checkbox
          checked={allSelected}
          onChange={handleToggleAll}
          aria-label={allSelected ? t("picker.deselect.all") : t("picker.select.all")}
        />
        {allSelected ? t("picker.deselect.all") : t("picker.select.all")}
        <span className="text-hint ml-auto text-xs tabular-nums">
          {t("picker.file.count", { count: selected.size })} /{" "}
          {t("picker.file.count", { count: torrent?.files.length ?? 0 })}
          {" - "}
          {formatBytes(selectedSize)} / {formatBytes(totalSize)}
        </span>
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {torrent &&
          groupFilesByDirectory(torrent.files, fileOrder).map((group) => {
            const indices = group.files.map((file) => file.index);
            const folderOn = indices.every((index) => selected.has(index));

            return (
              <div key={group.dir || "__root__"}>
                {group.dir && (
                  <Button
                    variant="bare"
                    size="none"
                    onClick={() => toggleFolder(indices)}
                    aria-pressed={folderOn}
                    title={group.dir}
                    className="windows95-font hover:bg-surface flex w-full cursor-pointer items-center gap-1 px-1 py-0.5 text-left text-xs select-none"
                  >
                    <ImageComponent
                      src="/images/w2k_folder_closed.ico"
                      alt=""
                      className="size-4 shrink-0"
                    />
                    <span className="truncate font-bold">{group.dir}</span>
                    <span className="text-hint ml-auto tabular-nums">
                      {formatBytes(group.files.reduce((s, f) => s + f.size, 0))}
                    </span>
                  </Button>
                )}
                {group.files.map((item) => {
                  const conflict = conflictingFiles.has(item.name);
                  const picked = selected.has(item.index);

                  return (
                    <label
                      key={item.index}
                      aria-selected={picked}
                      className="windows95-text hover:bg-surface windows95-border flex w-full cursor-pointer items-center gap-1 border-t px-1 py-0.5 select-none odd:bg-black/5"
                    >
                      <Checkbox
                        checked={picked}
                        onChange={() => toggleFile(item.index)}
                        className="shrink-0"
                        aria-label={item.displayName}
                      />
                      <ImageComponent
                        src={`/images/${torrentFileIcon(item.name)}`}
                        alt=""
                        className="size-4 shrink-0"
                      />
                      <span
                        className="windows95-text flex-1 truncate text-xs"
                        title={item.displayName}
                      >
                        {parseTitlesSearch
                          ? formatParsedTitle(item.displayName, t)
                          : item.displayName}
                      </span>
                      <span className="text-hint shrink-0 text-xs tabular-nums">
                        {formatBytes(item.size)}
                      </span>
                      {conflict && (
                        <span className="text-destructive shrink-0 text-xs">
                          {t("picker.exists")}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            );
          })}
      </div>
    </div>
  );
}

export default PickerFiles;
