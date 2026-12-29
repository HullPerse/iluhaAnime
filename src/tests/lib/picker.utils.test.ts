import { describe, expect, it } from "vite-plus/test";

import {
  analyzePickerSafety,
  isDownloadBlocked,
  recommendedSelection,
} from "@/lib/torrent/picker.utils";

const FILES = [
  { index: 0, name: "Movie.2024.1080p.mkv", size: 2_000_000_000 },
  { index: 1, name: "Movie.2024.1080p.mp4.exe", size: 12_000 },
  { index: 2, name: "Movie.2024.1080p.LNK", size: 1_000 },
  { index: 3, name: "Sample/clip.mkv", size: 40_000_000 },
  { index: 4, name: "movie.nfo", size: 4_000 },
  { index: 5, name: "movie.sample.mkv", size: 10_000_000 },
  { index: 6, name: "Movie.2024.1080p.en.srt", size: 80_000 },
];

describe("picker/safety", () => {
  it("flags executables, disguised extensions, samples and junk", () => {
    const report = analyzePickerSafety(FILES);

    expect(report.dangerIndices).toEqual([1, 2]);
    expect(report.junkIndices).toEqual([4]);
    expect(report.sampleIndices).toEqual([3, 5]);
    expect(report.flagged).toEqual(
      expect.arrayContaining([
        { index: 1, risk: "danger", reason: "doubleExtension" },
        { index: 2, risk: "danger", reason: "shortcut" },
        { index: 3, risk: "sample", reason: "sample" },
        { index: 4, risk: "junk", reason: "junk" },
        { index: 5, risk: "sample", reason: "sample" },
      ]),
    );
  });

  it("selects the main video and safe sidecars without flagged files", () => {
    const report = analyzePickerSafety(FILES);

    expect(report.mainVideoIndex).toBe(0);
    expect(report.recommendedIndices).toEqual([0, 6]);
    expect(recommendedSelection(FILES)).toEqual([0, 6]);
  });

  it("finds the main video by extension when no flagged files exist", () => {
    const report = analyzePickerSafety([
      { index: 0, name: "readme.txt", size: 500 },
      { index: 1, name: "Episode.01.1080p.mkv", size: 1_000 },
      { index: 2, name: "Episode.02.1080p.MKV", size: 3_000 },
    ]);

    expect(report.mainVideoIndex).toBe(2);
  });

  it("selects safe files from a file list and blocks invalid downloads", () => {
    const selected = recommendedSelection([
      {
        index: 0,
        name: "main.mkv",
        size: 100,
      },
      {
        index: 1,
        name: "main.mp4.exe",
        size: 100,
      },
    ]);

    expect(selected).toEqual([0]);
    expect(isDownloadBlocked(true, "/save", 1, null)).toBe(true);
    expect(isDownloadBlocked(false, "/save", 0, null)).toBe(true);
    expect(isDownloadBlocked(false, "", 1, null)).toBe(true);
    expect(isDownloadBlocked(false, "/save", 1, null)).toBe(false);
  });
});
