import { Monitor, Play, Search } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { joinMediaPath, openFileInPlayer } from "@/lib/player/media.utils";
import UpscalePlayer from "@/routes/components/player/upscale/modal.upscale";
import type { ActionsPartProps } from "@/types/torrent/actions.torrent";
import type { TorrentTreeFile } from "@/types/torrent/torrent";

import { QueueStatusIcon } from "@/routes/components/torrent/queue.status.icon.torrent";

export function PlayerFileActions({
  file,
  fullPath,
  path,
  queueMap,
  extraFiles,
  onDeleteExtraFile,
  onUpscaleDone,
  onPlay,
  onOpenInApp,
  track,
  onSearch,
}: {
  file: TorrentTreeFile;
  fullPath: string | undefined;
  path?: string;
  queueMap: Map<string, string>;
  extraFiles?: { name: string; size: number; fullPath: string }[];
  onDeleteExtraFile?: (file: { fullPath: string; name: string }) => void;
  onUpscaleDone?: () => void;
  onPlay?: (path: string, name: string) => void;
  onOpenInApp?: (fullPath: string) => void;
  track?: boolean;
  onSearch?: () => void;
}) {
  const { t, builtinTitle, externalTitle, searchTitle, upscaledExtra, busy, searchDisabled } =
    useLogicPart1({ extraFiles, file, fullPath, path, queueMap, track });

  return (
    <renderParts.part1
      fullPath={fullPath}
      upscaledExtra={upscaledExtra}
      onDeleteExtraFile={onDeleteExtraFile}
      t={t}
      busy={busy}
      queueMap={queueMap}
      onUpscaleDone={onUpscaleDone}
      file={file}
      onPlay={onPlay}
      onOpenInApp={onOpenInApp}
      builtinTitle={builtinTitle}
      externalTitle={externalTitle}
      onSearch={onSearch}
      searchTitle={searchTitle}
      searchDisabled={searchDisabled}
      path={path}
    />
  );
}

const renderParts = { part1: renderPart1 };
function useLogicPart1({
  extraFiles,
  file,
  fullPath,
  path,
  queueMap,
  track,
}: {
  extraFiles: { name: string; size: number; fullPath: string }[] | undefined;
  file: import("@/types/torrent/torrent").TorrentTreeFile;
  fullPath: string | undefined;
  path: string | undefined;
  queueMap: Map<string, string>;
  track: boolean | undefined;
}) {
  const { t } = useI18n();
  const builtinTitle = useKeybindTitle(t("player.folder.builtin.player"), "tree.builtin");
  const externalTitle = useKeybindTitle(t("player.folder.open.media.player"), "tree.external");
  const searchTitle = useKeybindTitle(t("player.folder.search.anilist"), "tree.search");
  const upscaledExtra = extraFiles?.find((e) => e.name === file.displayName);
  const resolvedForQueue = fullPath ?? (path ? joinMediaPath(path, file.name) : undefined);
  const queueStatus = resolvedForQueue ? queueMap.get(resolvedForQueue) : undefined;
  const busy = queueStatus === "queued" || queueStatus === "processing";
  const searchDisabled = track === true || busy;

  return { t, builtinTitle, externalTitle, searchTitle, upscaledExtra, busy, searchDisabled };
}

function renderPart1({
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
  path,
}: ActionsPartProps) {
  return (
    <div className="ml-auto flex flex-row gap-1">
      {fullPath ? (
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
      ) : (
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
      )}
    </div>
  );
}
