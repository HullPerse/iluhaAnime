import { describe, expect, it } from "vitest";

import { mergeDetectedSections } from "@/lib/player/detectedSections.utils";
import { chapterTitleAt, nearestChapterEdge } from "@/lib/player/timeline.utils";
import type { DetectedSection, MpvChapter } from "@/types/player/videoPlayer";

const source: MpvChapter[] = [
  { title: "Intro", time: 75, end: 165 },
  { title: "Scene 1", time: 165 },
  { title: "Preview", time: 1320 },
];
const found: DetectedSection[] = [
  { kind: "opening", start: 80, end: 170, confidence: 0.98 },
  { kind: "ending", start: 1230, end: 1320, confidence: 0.96 },
];

describe("detected section modes", () => {
  it("keeps file chapters when disabled", () => {
    expect(mergeDetectedSections(source, found, "off")).toBe(source);
  });

  it("fills only the missing kind", () => {
    expect(mergeDetectedSections(source, found, "missing")).toEqual([
      source[0],
      source[1],
      { title: "Ending", time: 1230, end: 1320 },
      source[2],
    ]);
  });

  it("prefers confident detected sections while preserving other chapters", () => {
    expect(mergeDetectedSections(source, found, "prefer")).toEqual([
      { title: "Opening", time: 80, end: 170 },
      source[1],
      { title: "Ending", time: 1230, end: 1320 },
      source[2],
    ]);
  });

  it("does not replace a file chapter with an uncertain result", () => {
    expect(mergeDetectedSections(source, [{ ...found[0], confidence: 0.913 }], "prefer")).toBe(
      source
    );
  });

  it("creates a visible chapter boundary after an opening in a file without chapters", () => {
    const chapters = mergeDetectedSections([], [found[0]], "missing");

    expect(chapters).toEqual([
      { title: "Opening", time: 80, end: 170 },
      { title: "Episode", time: 170 },
    ]);
    expect(chapterTitleAt(chapters, 120, 1400)).toBe("Opening");
    expect(chapterTitleAt(chapters, 200, 1400)).toBe("Episode");
    expect(nearestChapterEdge(chapters, 1400, 171)).toBe(170);
  });
});
