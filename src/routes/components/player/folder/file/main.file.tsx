import type { Readable } from "@hullperse/hp_utils/types";
import { ListVideo } from "lucide-react";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import ContextMenu from "@/components/shared/context.menu.component";
import TreeRowNumber from "@/components/shared/tree.number.component";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import ImageComponent from "@/components/ui/image.component";
import type { useI18n } from "@/hooks/i18n.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import type { VideoFileEntry } from "@/types/core/fs";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { ContextMenuEntry } from "@/types/ui/context.menu";

function FileMain({
  treeRows,
  anchorPath,
  file,
  fileSelection,
  fileMenuEntries,
  entryDisabled,
  openInAppPlayer,
  handleClick,
  parseTitles,
  t,
  queueStatus,
}: {
  treeRows: readonly TreeRow[];
  anchorPath: string | Readable<string | null> | null;
  file: VideoFileEntry;
  fileSelection:
    | {
        entries: ContextMenuEntry[];
        checked: boolean | undefined;
        handleToggle: () => void;
        onClick: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
      }
    | undefined;
  fileMenuEntries: ContextMenuEntry[];
  entryDisabled: boolean;
  openInAppPlayer: (path: string) => Promise<void>;
  handleClick: (e: React.MouseEvent<HTMLSpanElement, MouseEvent>) => void;
  parseTitles: boolean;
  t: ReturnType<typeof useI18n>["t"];
  queueStatus: string | undefined;
}) {
  return (
    <>
      <TreeRowNumber rows={treeRows} anchorPath={anchorPath} rowPath={file.path ?? ""} />
      {fileSelection?.checked !== undefined && (
        <Checkbox
          checked={fileSelection.checked}
          onChange={fileSelection.handleToggle}
          aria-label={file.name}
        />
      )}
      <ImageComponent src="/images/w2k_wmp_11.ico" alt="" className="size-4" />
      <ContextMenu entries={fileMenuEntries}>
        <Button
          variant="bare"
          size="none"
          type="button"
          title={file.name}
          className="windows95-text flex-1 truncate text-left select-none"
          data-tree-activate
          onContextMenuCapture={(e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            e.stopPropagation();

            if (entryDisabled || !file.path) return;
            ignore(openInAppPlayer(file.path));
          }}
          onClick={handleClick}
        >
          {parseTitles ? formatParsedTitle(file.path || file.name, t) : file.name}
        </Button>
      </ContextMenu>

      <span className="windows95-text text-hint">{formatBytes(file.size)}</span>

      {queueStatus === "queued" && <ListVideo className="text-hint size-3 shrink-0" />}
    </>
  );
}

export default FileMain;
