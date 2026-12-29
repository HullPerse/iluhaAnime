import { Monitor, Play, Search } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { openFileInPlayer } from "@/lib/player/media.utils";
import type { ActionsPartProps } from "@/types/torrent/actions.torrent";

import { QueueStatusIcon } from "@/routes/components/torrent/queue.status.icon.torrent";
import UpscalePlayer from "@/routes/components/player/upscale/modal.upscale";

export function FullPathActions({
  fullPath,
  upscaledExtra,
  onDeleteExtraFile,
  t,
  busy,
  queueMap,
  onUpscaleDone,
  file,
  onPlay,
  onOpenInApp,
  builtinTitle,
  externalTitle,
  onSearch,
  searchTitle,
  searchDisabled,
}: ActionsPartProps) {
  if (!fullPath) return null;

  return (
    <>
      <Button
        rendered={!!upscaledExtra && !!onDeleteExtraFile}
        hint={t("common.delete")}
        size="icon"
        className="size-4"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();

          if (upscaledExtra) onDeleteExtraFile?.(upscaledExtra);
        }}
      >
        <ImageComponent src="/images/w2k_dustbin.ico" alt="" className="size-4" />
      </Button>

      <QueueStatusIcon status={queueMap.get(fullPath)} />

      <span data-file-action="upscale" className="contents">
        <UpscalePlayer filePath={fullPath} onDone={onUpscaleDone} exists={file.exists} />
      </span>
      {(onPlay || onOpenInApp) && (
        <Button
          hint={builtinTitle}
          size="icon"
          className="size-4"
          data-file-action="builtin"
          onClick={(e) => {
            e.stopPropagation();

            if (onPlay) onPlay(fullPath, file.displayName);
            else onOpenInApp?.(fullPath);
          }}
          disabled={!file.exists}
        >
          <Play className="size-3" />
        </Button>
      )}
      <Button
        hint={externalTitle}
        size="icon"
        className="size-4"
        data-file-action="external"
        onClick={(e) => {
          e.stopPropagation();
          openFileInPlayer(fullPath);
        }}
        disabled={!file.exists}
      >
        <Monitor className="size-3" />
      </Button>
      {onSearch && (
        <Button
          title={searchTitle}
          aria-label={t("player.folder.search.anilist")}
          size="icon"
          className="size-4"
          data-file-action="search"
          onClick={(e) => {
            e.stopPropagation();
            onSearch();
          }}
          disabled={searchDisabled}
        >
          <Search className="size-3" />
        </Button>
      )}
    </>
  );
}
