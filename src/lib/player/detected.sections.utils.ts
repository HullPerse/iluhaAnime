import { createMatch } from "@hullperse/hp_utils/match";
import { skipLabel } from "@/lib/core/player/skip.utils";
import type {
  DetectedSection,
  MpvChapter,
  SectionDetectionMode,
  SectionFilterMode,
} from "@/types/player/video.player";

const getSectionLimits = createMatch<DetectedSection["kind"]>().exhaustive({
  intro: [5, 49],
  opening: [5, 120],
  ending: [20, 120],
});

const getSectionTitle = createMatch<DetectedSection["kind"]>().exhaustive({
  intro: "Intro",
  opening: "Opening",
  ending: "Ending",
});

const MIN_CONFIDENCE = 0.92;

function chapterKind(title: string): DetectedSection["kind"] | null {
  const label = skipLabel(title);

  if (label === "OP") return "opening";

  if (label === "ED") return "ending";

  if (label === "Intro") return "intro";

  return null;
}

function sectionTitle(section: DetectedSection, filter: SectionFilterMode): string {
  const title = getSectionTitle(section.kind);

  return filter === "percent" ? `${title} (${Math.round(section.confidence * 100)}%)` : title;
}

export function mergeDetectedSections(
  source: MpvChapter[],
  detected: DetectedSection[],
  mode: SectionDetectionMode,
  filter: SectionFilterMode = "on",
): MpvChapter[] {
  if (mode === "off" || detected.length === 0) return source;

  const accepted = detected.filter((section) => {
    const [min, max] = getSectionLimits(section.kind);
    const length = section.end - section.start;

    return (
      Number.isFinite(section.start) &&
      Number.isFinite(section.end) &&
      section.start >= 0 &&
      section.end > section.start &&
      length >= min &&
      length <= max &&
      (filter !== "on" || section.confidence >= MIN_CONFIDENCE) &&
      (mode === "prefer" || !source.some((chapter) => chapterKind(chapter.title) === section.kind))
    );
  });

  if (accepted.length === 0) return source;

  const replaced = new Set(accepted.map((section) => section.kind));
  const retained = source.filter((chapter) => {
    const kind = chapterKind(chapter.title);

    return mode !== "prefer" || kind === null || !replaced.has(kind);
  });
  const base = [
    ...retained,
    ...accepted.map((section) => ({
      title: sectionTitle(section, filter),
      time: section.start,
      end: section.end,
    })),
  ].sort((a, b) => a.time - b.time);
  const continuation = accepted
    .filter(
      (section) =>
        section.kind !== "ending" &&
        !base.some((chapter) => Math.abs(chapter.time - section.end) <= 5),
    )
    .map((section) => ({
      title:
        retained.toReversed().find((chapter) => chapter.time <= section.end)?.title ?? "Episode",
      time: section.end,
    }));

  return [...base, ...continuation].sort((a, b) => a.time - b.time);
}
