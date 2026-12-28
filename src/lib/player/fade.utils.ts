import type { EndOfFileMode } from "@/types/player/video.player";

export const MAX_FADE_SECONDS = 12;

export function clampFadeSeconds(value: number): number {
  if (!Number.isFinite(value)) return 0;

  return Math.min(MAX_FADE_SECONDS, Math.max(0, Math.round(value)));
}

export function audioFadeFilter(
  loudnorm: boolean,
  fade: { seconds: number; duration: number; fadeOut: boolean },
): string {
  const parts: string[] = [];

  if (loudnorm) parts.push("loudnorm");

  if (fade.seconds > 0) {
    parts.push(`afade=t=in:st=0:d=${fade.seconds}`);

    if (fade.fadeOut && fade.duration > 0) {
      const seconds = Math.min(fade.seconds, fade.duration);
      parts.push(`afade=t=out:st=${fade.duration - seconds}:d=${seconds}`);
    }
  }

  return parts.join(",");
}

export function videoFadeOpacity({
  timePos,
  duration,
  fadeSeconds,
  paused,
  eofMode,
  hasNext = false,
}: {
  timePos: number;
  duration: number;
  fadeSeconds: number;
  paused: boolean;
  eofMode: EndOfFileMode;
  hasNext?: boolean;
}): number {
  if (fadeSeconds <= 0 || paused || timePos < 0) return 0;

  let opacity = 0;

  if (timePos < fadeSeconds) opacity = 1 - timePos / fadeSeconds;

  if (hasNext && eofMode === "next" && duration > 0) {
    const remaining = duration - timePos;
    const seconds = Math.min(fadeSeconds, duration);

    if (remaining <= seconds) {
      const outgoing = Math.max(0, Math.min(1, 1 - remaining / seconds));
      opacity = 1 - (1 - opacity) * (1 - outgoing);
    }
  }

  return Math.max(0, Math.min(1, opacity));
}
