import type { FileSelectionRow } from "@/types/ui/torrent/file/rows";
import { ArrowDownNarrowWide } from "lucide-react";
import type { MouseEvent } from "react";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { handlePlayerCtxMenu } from "@/lib/torrent/torrent.file.row.utils";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import type { TorrentTreeFile } from "@/types/torrent/torrent";
import { FileNameCell } from "@/routes/components/torrent/rows/file/name.cell.file";
import type { FileRowInteractions } from "@/types/core/file.rows";

function FileSelect({
  fileSelection,
  file,
  onToggleFile,
  checked,
  interactions,
  openSearch,
  type,
  track,
  busy,
  resolvedPath,
  path,
  onOpenInApp,
  menuEntries,
  handleCtrlContextMenu,
  parseTitles,
  fullPath,
  t,
  sequential,
}: {
  fileSelection: FileSelectionRow | undefined;
  file: TorrentTreeFile;
  onToggleFile: (() => void) | undefined;
  checked: boolean;
  interactions: FileRowInteractions;
  openSearch: () => void;
  type: "player" | "torrent";
  track: boolean;
  busy: boolean;
  resolvedPath: string | undefined;
  path: string | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  menuEntries: ContextMenuEntry[] | null;
  handleCtrlContextMenu: (event: MouseEvent) => void;
  parseTitles: boolean;
  fullPath: string | undefined;
  t: ReturnType<typeof useI18n>["t"];
  sequential: boolean | undefined;
}) {
  return (
    <>
      {fileSelection?.checked !== undefined && (
        <Checkbox
          checked={fileSelection.checked}
          onChange={fileSelection.handleToggle}
          aria-label={file.displayName}
        />
      )}
      {onToggleFile && (
        <Checkbox
          checked={checked}
          onChange={onToggleFile}
          disabled={file.completed}
          className="size-3"
          data-vim-target="file-check"
          aria-label={file.displayName}
        />
      )}

      <ImageComponent src="/images/w2k_wmp_11.ico" alt="" className="size-4" />

      <FileNameCell
        title={file.displayName}
        interactions={interactions}
        onActivate={openSearch}
        onOpenFolder={(e) => {
          handlePlayerCtxMenu(e, {
            type,
            track,
            busy,
            completed: file.completed,
            exists: file.exists,
            resolvedPath,
            saveDir: path,
            onOpenInApp,
          });
        }}
        menuEntries={menuEntries}
        onCtrlContextMenu={handleCtrlContextMenu}
      >
        {type === "player" && parseTitles
          ? formatParsedTitle(fullPath ?? file.displayName, t)
          : file.displayName}
      </FileNameCell>

      {sequential && (
        <span
          className="text-secondary shrink-0"
          title={t("torrent.sequential.current")}
          data-testid="torrent-file-sequential"
        >
          <ArrowDownNarrowWide className="size-3.5" />
        </span>
      )}
    </>
  );
}

export default FileSelect;
