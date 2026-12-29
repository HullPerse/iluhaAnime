import type { MpvChapter } from "@/types/player/video.player";
import Timeline from "@/routes/components/player/media/timeline.player";
import VolumeControl from "@/routes/components/player/media/volume.player";

function ModernTimeline({
  volume,
  muted,
  onVolume,
  onMute,
  duration,
  chapters,
  seekTarget,
  onScrub,
  onCommitSeek,
}: {
  volume: number;
  muted: boolean;
  onVolume: (volume: number) => void;
  onMute: () => void;
  duration: number;
  chapters: MpvChapter[];
  seekTarget: number | null;
  onScrub: (time: number) => void;
  onCommitSeek: (time: number) => void;
}) {
  return (
    <div className="flex flex-row items-center gap-1 px-1">
      <VolumeControl
        align="left"
        volume={volume}
        muted={muted}
        onVolume={onVolume}
        onMute={onMute}
      />
      <div className="min-w-0 flex-1">
        <Timeline
          duration={duration}
          chapters={chapters}
          seekTarget={seekTarget}
          onScrub={onScrub}
          onCommitSeek={onCommitSeek}
        />
      </div>
    </div>
  );
}

export default ModernTimeline;
