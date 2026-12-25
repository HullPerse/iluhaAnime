import { describe, expect, it } from "vitest";

import { mergeDetectedSections } from "@/lib/player/detectedSections.utils";
import { chapterTitleAt, nearestChapterEdge } from "@/lib/player/timeline.utils";
import type { DetectedSection, MpvChapter } from "@/types/player/videoPlayer";

const source: MpvChapter[] = [
  { title: "Opening", time: 75, end: 165 },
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

  it("keeps detected intro and opening as separate chapters", () => {
    const detected: DetectedSection[] = [
      { kind: "intro", start: 0, end: 20, confidence: 0.97 },
      { kind: "opening", start: 20, end: 110, confidence: 0.98 },
    ];

    expect(mergeDetectedSections([], detected, "missing")).toEqual([
      { title: "Intro", time: 0, end: 20 },
      { title: "Opening", time: 20, end: 110 },
      { title: "Episode", time: 110 },
    ]);
  });

  it("does not treat a file Intro chapter as an existing opening", () => {
    const withIntro: MpvChapter[] = [
      { title: "Intro", time: 0, end: 20 },
      { title: "Episode", time: 20 },
    ];
    const opening: DetectedSection[] = [
      { kind: "opening", start: 20, end: 110, confidence: 0.98 },
    ];

    expect(mergeDetectedSections(withIntro, opening, "missing")).toEqual([
      withIntro[0],
      withIntro[1],
      { title: "Opening", time: 20, end: 110 },
      { title: "Episode", time: 110 },
    ]);
  });

  it("accepts a short repeat as an opening when no long opening exists", () => {
    const short: DetectedSection[] = [
      { kind: "opening", start: 10, end: 30, confidence: 0.96 },
    ];

    expect(mergeDetectedSections([], short, "missing")).toEqual([
      { title: "Opening", time: 10, end: 30 },
      { title: "Episode", time: 30 },
    ]);
  });

  it("keeps low-confidence sections when the filter is off", () => {
    const uncertain: DetectedSection[] = [
      { kind: "opening", start: 80, end: 170, confidence: 0.6 },
    ];

    expect(mergeDetectedSections([], uncertain, "missing", "off")).toEqual([
      { title: "Opening", time: 80, end: 170 },
      { title: "Episode", time: 170 },
    ]);
  });

  it("shows the confidence percent for every section in percent mode", () => {
    const detected: DetectedSection[] = [
      { kind: "opening", start: 80, end: 170, confidence: 0.873 },
      { kind: "ending", start: 1230, end: 1320, confidence: 0.96 },
    ];

    expect(mergeDetectedSections([], detected, "missing", "percent")).toEqual([
      { title: "Opening (87%)", time: 80, end: 170 },
      { title: "Episode", time: 170 },
      { title: "Ending (96%)", time: 1230, end: 1320 },
    ]);
  });

  it("rejects sections outside the kind limits", () => {
    expect(
      mergeDetectedSections(
        [],
        [{ kind: "intro", start: 0, end: 4, confidence: 0.99 }],
        "missing"
      )
    ).toEqual([]);
    expect(
      mergeDetectedSections(
        [],
        [{ kind: "ending", start: 1300, end: 1310, confidence: 0.99 }],
        "missing"
      )
    ).toEqual([]);
  });
});
