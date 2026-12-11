import { usePlayerDiscordPresence } from "@/hooks/player/discordPresence.hook";
import { useStreamPin } from "@/hooks/player/streamPin.hook";
import { useStreamPrefetch } from "@/hooks/player/streamPrefetch.hook";
import type { StreamOpen } from "@/types/player/videoPlayer";

export function PlayerRuntime({
  stream,
  loadingFile,
  hasNext,
}: {
  stream: StreamOpen | null;
  loadingFile: boolean;
  hasNext: boolean;
}) {
  usePlayerDiscordPresence();
  useStreamPin(stream, loadingFile);
  useStreamPrefetch(stream, hasNext, loadingFile);

  return null;
}
