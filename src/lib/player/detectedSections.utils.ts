import { skipLabel } from "@/lib/core/player/skip.utils";
import type { DetectedSection, MpvChapter, SectionDetectionMode } from "@/types/player/videoPlayer";

function chapterKind(title: string): DetectedSection["kind"] | null {
  const label = skipLabel(title);

  if (label === "OP" || label === "Intro") return "opening";

  if (label === "ED") return "ending";

  return null;
}

export function mergeDetectedSections(
  source: MpvChapter[],
  detected: DetectedSection[],
  mode: SectionDetectionMode
): MpvChapter[] {
  if (mode === "off" || detected.length === 0) return source;

  const accepted = detected.filter(
    (section) =>
      Number.isFinite(section.start) &&
      Number.isFinite(section.end) &&
      section.start >= 0 &&
      section.end > section.start &&
      section.end - section.start <= 120 &&
      section.confidence >= 0.95 &&
      (mode === "prefer" || !source.some((chapter) => chapterKind(chapter.title) === section.kind))
  );

  if (accepted.length === 0) return source;

  const replaced = new Set(accepted.map((section) => section.kind));
  const retained = source.filter((chapter) => {
    const kind = chapterKind(chapter.title);

    return mode !== "prefer" || kind === null || !replaced.has(kind);
  });
  const continuation = accepted
    .filter(
      (section) =>
        section.kind === "opening" &&
        !retained.some((chapter) => Math.abs(chapter.time - section.end) <= 5)
    )
    .map((section) => ({
      title:
        retained.toReversed().find((chapter) => chapter.time <= section.end)?.title ??
        "Episode",
      time: section.end,
    }));

  return [
    ...retained,
    ...accepted.map((section) => ({
      title: section.kind === "opening" ? "Opening" : "Ending",
      time: section.start,
      end: section.end,
    })),
    ...continuation,
  ].sort((a, b) => a.time - b.time);
}
