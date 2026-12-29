import { cn } from "cn";
import { Captions, ListVideo, Square, SquareX } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { PlayerStream } from "@/types/player/player.stream";
import { formatClock } from "@/lib/core/text/time.utils";
import type { MpvTrack } from "@/types/player/video.player";
import StreamControl from "@/routes/components/player/media/stream.player";

function ModernOptions({
  subCycleTitle,
  t,
  onCycleSub,
  tracks,
  playlistOpen,
  playlistTitle,
  onTogglePlaylist,
  stream,
  onPlayIndex,
  immersive,
  autoHideTitle,
  onToggleAutoHide,
  autoHide,
  live,
  seekTarget,
  timePos,
  duration,
}: {
  subCycleTitle: string;
  t: ReturnType<typeof useI18n>["t"];
  onCycleSub: () => void;
  tracks: MpvTrack[];
  playlistOpen: boolean;
  playlistTitle: string;
  onTogglePlaylist: () => void;
  stream: PlayerStream;
  onPlayIndex: ((index: number) => Promise<void>) | undefined;
  immersive: boolean;
  autoHideTitle: string;
  onToggleAutoHide: () => void;
  autoHide: boolean;
  live: boolean;
  seekTarget: number | null;
  timePos: number;
  duration: number;
}) {
  return (
    <>
      <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
        <Button
          size="icon"
          className="size-6"
          title={subCycleTitle}
          aria-label={t("player.media.controls.subtitles")}
          onClick={onCycleSub}
          disabled={!tracks.some((track) => track.type === "sub")}
        >
          <Captions className="size-4" />
        </Button>
        <Button
          size="icon"
          className={cn("size-6", playlistOpen && "bg-secondary text-white")}
          title={playlistTitle}
          aria-label={t("player.media.playlist.toggle")}
          onClick={onTogglePlaylist}
        >
          <ListVideo className="size-4" />
        </Button>
      </section>

      <StreamControl stream={stream} onPlayIndex={onPlayIndex} />

      {immersive && (
        <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
          <Button
            size="icon"
            className="size-6"
            title={autoHideTitle}
            aria-label={t("player.media.key.autohide.toggle")}
            onClick={onToggleAutoHide}
          >
            <span className="text-xs font-bold">{autoHide ? <SquareX /> : <Square />}</span>
          </Button>
        </section>
      )}

      <section className="border-muted ml-auto flex h-6 items-center border-l-2 px-1">
        <span className="windows95-text text-xs tabular-nums">
          {live
            ? t("player.media.live")
            : `${formatClock(seekTarget ?? timePos)} / ${formatClock(duration)}`}
        </span>
      </section>
    </>
  );
}

export default ModernOptions;
