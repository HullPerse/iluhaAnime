import type { BaseUIEvent } from "@base-ui/react/types";
import { Monitor, Play, Search } from "lucide-react";
import { parseMediaPath } from "@hullperse/hp_utils/media/parse";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import type { useI18n } from "@/hooks/i18n.hook";
import { openFileInPlayer } from "@/lib/player/media.utils";
import { setAnilistSearchQuery } from "@/store/search.store";
import type { VideoFileEntry } from "@/types/core/fs";
import UpscalePlayer from "@/routes/components/player/upscale/modal.upscale";

function FileActions({
  queueStatus,
  disabled,
  file,
  entryDisabled,
  handleButtonClick,
  builtinTitle,
  t,
  externalTitle,
  searchTitle,
}: {
  queueStatus: string | undefined;
  disabled: boolean;
  file: VideoFileEntry;
  entryDisabled: boolean;
  handleButtonClick: (e: BaseUIEvent<React.MouseEvent<HTMLButtonElement, MouseEvent>>) => void;
  builtinTitle: string;
  t: ReturnType<typeof useI18n>["t"];
  externalTitle: string;
  searchTitle: string;
}) {
  return (
    <>
      {queueStatus === "processing" && <SmallLoader size={3} className="text-highlight shrink-0" />}

      {!disabled && file.path && (
        <span data-file-action="upscale" className="contents">
          <UpscalePlayer filePath={file.path} />
        </span>
      )}
      <Button
        size="icon"
        className="h-4 w-4"
        disabled={entryDisabled}
        data-file-action="builtin"
        onClick={handleButtonClick}
        hint={builtinTitle}
      >
        <Play className="size-3" />
      </Button>
      <Button
        size="icon"
        className="h-4 w-4"
        disabled={entryDisabled}
        onClick={(e) => {
          e.stopPropagation();

          if (file.path) openFileInPlayer(file.path);
        }}
        hint={disabled ? t("player.folder.track.disabled") : externalTitle}
        data-file-action="external"
      >
        <Monitor className="size-3" />
      </Button>
      <Button
        size="icon"
        className="h-4 w-4"
        disabled={entryDisabled}
        onClick={(e) => {
          e.stopPropagation();
          setAnilistSearchQuery(parseMediaPath(file.path || file.name).searchTitle);
        }}
        hint={searchTitle}
        data-file-action="search"
      >
        <Search className="size-3" />
      </Button>
    </>
  );
}

export default FileActions;
