import { Monitor, Play, Search } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { joinMediaPath, openFileInPlayer } from "@/lib/player/media.utils";
import type { ActionsPartProps } from "@/types/torrent/actions.torrent";

import { QueueStatusIcon } from "@/routes/components/torrent/queue.status.icon.torrent";
import UpscalePlayer from "@/routes/components/player/upscale/modal.upscale";

export function RelativePathActions({
  path,
  t,
  queueMap,
  file,
  onUpscaleDone,
  builtinTitle,
  onPlay,
  onOpenInApp,
  externalTitle,
  onSearch,
  searchTitle,
  searchDisabled,
}: ActionsPartProps) {
  return (
    <>
      {path && <QueueStatusIcon status={queueMap.get(joinMediaPath(path, file.name))} />}

      {path && (
        <span data-file-action="upscale" className="contents">
          <UpscalePlayer
            filePath={joinMediaPath(path, file.name)}
            exists={file.exists}
            onDone={onUpscaleDone}
          />
        </span>
      )}
      {path && (onPlay || onOpenInApp) && (
        <Button
          hint={builtinTitle}
          size="icon"
          className="size-4"
          data-file-action="builtin"
          onClick={(e) => {
            e.stopPropagation();

            if (onPlay) onPlay(joinMediaPath(path, file.name), file.displayName);
            else if (path) onOpenInApp?.(joinMediaPath(path, file.name));
          }}
          disabled={!file.exists}
        >
          <Play className="size-3" />
        </Button>
      )}
      {path && (
        <Button
          hint={externalTitle}
          size="icon"
          className="size-4"
          data-file-action="external"
          onClick={(e) => {
            e.stopPropagation();

            if (path) {
              openFileInPlayer(joinMediaPath(path, file.name));
            }
          }}
          disabled={!file.exists}
        >
          <Monitor className="size-3" />
        </Button>
      )}
      {path && onSearch && (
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
