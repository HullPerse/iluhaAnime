import { usePlayerDiscord } from "@/hooks/player/discord.presence.hook";
import { useStreamPin } from "@/hooks/player/stream.pin.hook";
import { useStreamPrefetch } from "@/hooks/player/stream.prefetch.hook";
import type { StreamOpen } from "@/types/player/video.player";

export function PlayerRuntime({
  stream,
  loadingFile,
  hasNext,
}: {
  stream: StreamOpen | null;
  loadingFile: boolean;
  hasNext: boolean;
}) {
  usePlayerDiscord();
  useStreamPin(stream, loadingFile);
  useStreamPrefetch(stream, hasNext, loadingFile);

  return null;
}
