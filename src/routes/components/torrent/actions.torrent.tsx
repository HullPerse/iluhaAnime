import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { joinMediaPath } from "@/lib/player/media.utils";
import type { TorrentTreeFile } from "@/types/torrent/torrent";

import { FullPathActions } from "@/routes/components/torrent/file/full/actions.file";
import { RelativePathActions } from "@/routes/components/torrent/file/relative/actions.file";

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
  const { t } = useI18n();
  const builtinTitle = useKeybindTitle(t("player.folder.builtin.player"), "tree.builtin");
  const externalTitle = useKeybindTitle(t("player.folder.open.media.player"), "tree.external");
  const searchTitle = useKeybindTitle(t("player.folder.search.anilist"), "tree.search");
  const upscaledExtra = extraFiles?.find((e) => e.name === file.displayName);
  const resolvedForQueue = fullPath ?? (path ? joinMediaPath(path, file.name) : undefined);
  const queueStatus = resolvedForQueue ? queueMap.get(resolvedForQueue) : undefined;
  const busy = queueStatus === "queued" || queueStatus === "processing";
  const searchDisabled = track === true || busy;

  return (
    <div className="ml-auto flex flex-row gap-1">
      {fullPath ? (
        <FullPathActions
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
      ) : (
        <RelativePathActions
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
      )}
    </div>
  );
}
