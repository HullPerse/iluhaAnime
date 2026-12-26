import { describe, expect, it } from "vite-plus/test";

import {
  MAX_FADE_SECONDS,
  audioFadeFilter,
  clampFadeSeconds,
  videoFadeOpacity,
} from "@/lib/player/fade.utils";

describe("player fade", () => {
  it("clamps the fade length to the slider range", () => {
    expect(clampFadeSeconds(-3)).toBe(0);
    expect(clampFadeSeconds(4.6)).toBe(5);
    expect(clampFadeSeconds(MAX_FADE_SECONDS + 5)).toBe(MAX_FADE_SECONDS);
    expect(clampFadeSeconds(Number.NaN)).toBe(0);
  });

  it("keeps loudnorm in the audio chain", () => {
    expect(audioFadeFilter(true, { seconds: 3, duration: 0, fadeOut: false })).toBe(
      "loudnorm,afade=t=in:st=0:d=3"
    );
    expect(audioFadeFilter(false, { seconds: 2, duration: 12, fadeOut: true })).toBe(
      "afade=t=in:st=0:d=2,afade=t=out:st=10:d=2"
    );
  });

  it("does not darken a paused frame", () => {
    expect(
      videoFadeOpacity({
        timePos: 0,
        duration: 100,
        fadeSeconds: 4,
        paused: true,
        eofMode: "next",
      })
    ).toBe(0);
  });

  it("darkens the start and the end of a playing file", () => {
    const base = {
      duration: 100,
      fadeSeconds: 4,
      paused: false,
      eofMode: "next" as const,
      hasNext: true,
    };

    expect(videoFadeOpacity({ ...base, timePos: 0 })).toBe(1);
    expect(videoFadeOpacity({ ...base, timePos: 2 })).toBe(0.5);
    expect(videoFadeOpacity({ ...base, timePos: 50 })).toBe(0);
    expect(videoFadeOpacity({ ...base, timePos: 98 })).toBe(0.5);
    expect(videoFadeOpacity({ ...base, timePos: 99.9 })).toBeCloseTo(0.975);
    expect(videoFadeOpacity({ ...base, timePos: 100 })).toBe(1);
    expect(videoFadeOpacity({ ...base, timePos: 100, hasNext: false })).toBe(0);
    expect(audioFadeFilter(true, { seconds: 0, duration: 100, fadeOut: true })).toBe("loudnorm");
  });

  it("does not fade out when EOF pauses or repeats", () => {
    for (const eofMode of ["none", "pause", "repeat"] as const) {
      expect(
        videoFadeOpacity({
          timePos: 99,
          duration: 100,
          fadeSeconds: 4,
          paused: false,
          eofMode,
        })
      ).toBe(0);
    }
  });
});
