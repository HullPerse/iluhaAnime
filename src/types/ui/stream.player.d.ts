import type { PlayerStream } from "@/types/player/player.stream";

export interface StreamControlProps {
  hidden?: boolean;
  stream: PlayerStream;
  onPlayIndex?: (index: number) => Promise<void>;
}
