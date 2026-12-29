import { cn } from "cn";
import { ListVideo, Square, SquareX } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { PlayerStream } from "@/types/player/player.stream";
import { PLAYER_SPEEDS as SPEEDS } from "@/lib/core/player/speed.utils";
import type { MpvTrack } from "@/types/player/video.player";
import StreamControl from "@/routes/components/player/media/stream.player";
import Tracks from "@/routes/components/player/media/tracks.player";
import VolumeControl from "@/routes/components/player/media/volume.player";
import type { StreamOpen } from "@/types/player/video.player";

function SpeedControls({
  speedRef,
  t,
  handleSetSpeedOpen,
  live,
  speed,
  speedOpen,
  onSpeed,
  setSpeedOpen,
  stream,
  onPlayIndex,
  playlistOpen,
  playlistTitle,
  onTogglePlaylist,
  hideTracks,
  streaming,
  tracks,
  onSelectAudio,
  onSelectSub,
  onAddAudio,
  onAddSubtitle,
  immersive,
  autoHideTitle,
  onToggleAutoHide,
  autoHide,
  volume,
  muted,
  onVolume,
  onMute,
}: {
  speedRef: React.RefObject<HTMLDivElement | null>;
  t: ReturnType<typeof useI18n>["t"];
  handleSetSpeedOpen: () => void;
  live: boolean;
  speed: number;
  speedOpen: boolean;
  onSpeed: (speed: number) => void;
  setSpeedOpen: React.Dispatch<React.SetStateAction<boolean>>;
  stream: PlayerStream;
  onPlayIndex: ((index: number) => Promise<void>) | undefined;
  playlistOpen: boolean;
  playlistTitle: string;
  onTogglePlaylist: () => void;
  hideTracks: boolean | undefined;
  streaming: StreamOpen | null;
  tracks: MpvTrack[];
  onSelectAudio: (id: number | "no") => void;
  onSelectSub: (id: number | "no") => void;
  onAddAudio: () => void;
  onAddSubtitle: () => void;
  immersive: boolean;
  autoHideTitle: string;
  onToggleAutoHide: () => void;
  autoHide: boolean;
  volume: number;
  muted: boolean;
  onVolume: (volume: number) => void;
  onMute: () => void;
}) {
  return (
    <>
      <section className="border-muted flex h-6 items-center gap-0.5 border-r-2 px-1">
        <div ref={speedRef} className="relative flex w-full items-center">
          <Button
            className="h-5 w-10 px-1"
            variant="default"
            title={t("player.media.osd.speed")}
            aria-label={t("player.media.osd.speed")}
            onClick={handleSetSpeedOpen}
            disabled={live}
          >
            {`${speed}x`}
          </Button>
          {speedOpen && !live && (
            <div className="windows95-border bg-primary absolute bottom-full left-0 z-(--z-dialog) mb-0.5 w-20">
              {SPEEDS.map((rate) => (
                <Button
                  key={rate}
                  className={cn(
                    "flex w-full p-1 whitespace-nowrap",
                    speed === rate && "bg-secondary text-white",
                  )}
                  onClick={() => {
                    onSpeed(rate);
                    setSpeedOpen(false);
                  }}
                >
                  {`${rate}x`}
                </Button>
              ))}
            </div>
          )}
        </div>
      </section>

      <StreamControl stream={stream} onPlayIndex={onPlayIndex} />

      <section className="border-muted flex h-6 items-center gap-0.5 border-r-2 px-1">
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

      {hideTracks !== true && streaming === null && tracks.length > 0 && (
        <Tracks
          tracks={tracks}
          onSelectAudio={onSelectAudio}
          onSelectSub={onSelectSub}
          onAddAudio={onAddAudio}
          onAddSubtitle={onAddSubtitle}
        />
      )}

      {immersive && (
        <section className="border-muted flex h-6 gap-1 border-l-2 px-1">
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

      <VolumeControl volume={volume} muted={muted} onVolume={onVolume} onMute={onMute} />
    </>
  );
}

export default SpeedControls;
