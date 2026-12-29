import { RefreshCw } from "lucide-react";
import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { onDiskTitle } from "@/lib/torrent/torrent.file.row.utils";
import type { TorrentTreeFile } from "@/types/torrent/torrent";
import { PlayerFileActions } from "@/routes/components/torrent/actions.torrent";
import { QueuePosition } from "@/routes/components/torrent/rows/file/queue.position.file";

function FileMeta({
  queuePosition,
  file,
  t,
  type,
  onRedownload,
  fullPath,
  path,
  queueMap,
  extraFiles,
  onDeleteExtraFile,
  onUpscaleDone,
  onPlay,
  onOpenInApp,
  track,
  openSearch,
}: {
  queuePosition: number | undefined;
  file: TorrentTreeFile;
  t: ReturnType<typeof useI18n>["t"];
  type: "player" | "torrent";
  onRedownload: ((fileIndex: number) => void) | undefined;
  fullPath: string | undefined;
  path: string | undefined;
  queueMap: Map<string, string>;
  extraFiles: { name: string; size: number; fullPath: string }[] | undefined;
  onDeleteExtraFile: ((file: { fullPath: string; name: string }) => void) | undefined;
  onUpscaleDone: (() => void) | undefined;
  onPlay: ((path: string, name: string) => void) | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  track: boolean;
  openSearch: () => void;
}) {
  return (
    <>
      <QueuePosition position={queuePosition} />

      {file.selected && !file.completed && file.size > 0 && (
        <ProgressBar
          className="ml-1 h-3 w-10 shrink-0"
          value={file.progress_bytes}
          max={file.size}
          ariaLabel={file.displayName}
        />
      )}

      <span
        className="text-hint min-w-16 shrink-0 text-right whitespace-nowrap tabular-nums"
        title={onDiskTitle(file, t)}
      >
        {formatBytes(file.size)}
      </span>

      {type === "torrent" && file.completed && !file.exists && onRedownload && (
        <Button
          hint={t("torrent.redownload")}
          size="icon"
          className="size-4"
          onClick={() => onRedownload(file.index)}
        >
          <RefreshCw className="size-3" />
        </Button>
      )}

      {type === "player" && (
        <PlayerFileActions
          file={file}
          fullPath={fullPath}
          path={path}
          queueMap={queueMap}
          extraFiles={extraFiles}
          onDeleteExtraFile={onDeleteExtraFile}
          onUpscaleDone={onUpscaleDone}
          onPlay={onPlay}
          onOpenInApp={onOpenInApp}
          track={track}
          onSearch={openSearch}
        />
      )}
    </>
  );
}

export default FileMeta;
