import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  DITHER_BAND_ROWS,
  DITHER_DEFAULTS,
  DITHER_RENDER_CACHE_CAPACITY,
} from "@/config/graphics/dither.config";
import { renderDitherImage } from "@/lib/graphics/dither.render.utils";
import {
  ditherBuffersEqual,
  ditherCacheKey,
  ditherRenderCache,
  extractPalette,
  subscribeWorkerJob,
} from "@/lib/graphics/dither.utils";
import { assetUrl, toUserImage } from "@/lib/graphics/image.utils";
import type { DitherEffectOptions, DitherRGB } from "@/types/graphics/dither";

vi.mock("@tauri-apps/api/core", async () => {
  const { mockInvoke } = await import("@/tests/mocks");

  return {
    invoke: mockInvoke,
    convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
  };
});

describe("utils/dither", () => {
  const NEUTRAL_OPTIONS: DitherEffectOptions = {
    ...DITHER_DEFAULTS,
    mode: "ordered",
    matrix: "bayer4",
    strength: 0,
    levels: 256,
    palette: [],
    paletteMix: 0,
    monochrome: false,
    contrast: 0,
    grain: 0,
    halftone: 0,
    dotSize: 4,
    dotSoftness: 0,
    glyphs: 0,
    glyphSize: 10,
    scanlines: 0,
    chromatic: 0,
    barrel: 0,
    vignette: 0,
  };

  const BW: DitherRGB[] = [
    [0, 0, 0],
    [255, 255, 255],
  ];

  function grayFrame(values: number[]): Uint8ClampedArray<ArrayBuffer> {
    const pixels = new Uint8ClampedArray(values.length * 4);

    for (let p = 0; p < values.length; p++) {
      const v = values[p] ?? 0;
      pixels[p * 4] = v;
      pixels[p * 4 + 1] = v;
      pixels[p * 4 + 2] = v;
      pixels[p * 4 + 3] = 255;
    }

    return pixels;
  }

  describe("renderDitherImage", () => {
    it("keeps neutral pixels unchanged", () => {
      const source = new Uint8ClampedArray([10, 20, 30, 255, 200, 150, 100, 255]);
      expect(Array.from(renderDitherImage(source, 2, 1, NEUTRAL_OPTIONS))).toEqual(
        Array.from(source),
      );
    });

    it("does not mutate the source buffer", () => {
      const source = new Uint8ClampedArray([10, 20, 30, 255, 200, 150, 100, 255]);
      renderDitherImage(source, 2, 1, NEUTRAL_OPTIONS);
      expect(Array.from(source)).toEqual([10, 20, 30, 255, 200, 150, 100, 255]);
    });

    it("collapses color to a single luminance channel when monochrome", () => {
      const source = new Uint8ClampedArray([100, 150, 200, 255]);
      const output = renderDitherImage(source, 1, 1, {
        ...NEUTRAL_OPTIONS,
        levels: 16,
        monochrome: true,
      });
      expect(output[0]).toBe(output[1]);
      expect(output[1]).toBe(output[2]);
    });

    it("quantizes each color channel to the tone grid", () => {
      const source = new Uint8ClampedArray([40, 130, 210, 255]);
      const output = renderDitherImage(source, 1, 1, { ...NEUTRAL_OPTIONS, levels: 4 });
      expect(Array.from(output)).toEqual([0, 170, 170, 255]);
    });

    it("maps everything to the single palette entry on full palette mix", () => {
      const source = new Uint8ClampedArray([200, 200, 200, 255]);
      const output = renderDitherImage(source, 1, 1, {
        ...NEUTRAL_OPTIONS,
        palette: [[0, 0, 0]],
        paletteMix: 1,
      });
      expect(Array.from(output)).toEqual([0, 0, 0, 255]);
    });

    it("ignores the palette when palette mix is zero", () => {
      const source = new Uint8ClampedArray([200, 200, 200, 255]);
      const output = renderDitherImage(source, 1, 1, {
        ...NEUTRAL_OPTIONS,
        palette: BW,
        paletteMix: 0,
      });
      expect(Array.from(output)).toEqual([200, 200, 200, 255]);
    });

    it("dithers palette boundaries apart at full strength", () => {
      const source = grayFrame([128, 128, 128, 128]);
      const output = renderDitherImage(source, 4, 1, {
        ...NEUTRAL_OPTIONS,
        levels: 3,
        strength: 1,
        matrix: "bayer4",
        palette: BW,
        paletteMix: 1,
      });

      for (let p = 0; p < 4; p++) {
        const value = output[p * 4];
        expect(value === 0 || value === 255).toBe(true);
      }
    });
  });

  logicPart2({ NEUTRAL_OPTIONS, BW, grayFrame });

  logicPart3();
});

describe("utils/image", () => {
  describe("asset urls", () => {
    it("leaves a plain path untouched without a version", () => {
      expect(assetUrl("C:/images/aaa.png")).toBe("http://asset.localhost/C%3A%2Fimages%2Faaa.png");
      expect(assetUrl("C:/images/aaa.png", null)).toBe(assetUrl("C:/images/aaa.png"));
      expect(assetUrl("C:/images/aaa.png", "")).toBe(assetUrl("C:/images/aaa.png"));
    });

    it("appends the version so a rewritten file gets a new url", () => {
      const first = assetUrl("C:/images/aaa.png", "100");
      const second = assetUrl("C:/images/aaa.png", "200");
      expect(first).toBe("http://asset.localhost/C%3A%2Fimages%2Faaa.png?v=100");
      expect(second).not.toBe(first);
    });

    it("carries the version into the image url but not the original", () => {
      const image = toUserImage({
        id: "aaa",
        name: "art.png",
        mimeType: "image/png",
        path: "C:/images/aaa.png",
        originalPath: "C:/images/aaa.original.png",
        version: "42",
        createdAt: 10,
      });
      expect(image.url).toContain("?v=42");
      expect(image.originalUrl).not.toContain("v=");
      expect(image.version).toBe("42");
    });

    it("passes the backend source through and defaults it to null", () => {
      const base = {
        id: "aaa",
        name: "art.png",
        mimeType: "image/png",
        path: "C:/images/aaa.png",
        originalPath: null,
        version: null,
        createdAt: 10,
      };
      expect(toUserImage(base).source).toBeNull();
      expect(toUserImage({ ...base, source: "remote" }).source).toBe("remote");
      expect(toUserImage({ ...base, source: "upload" }).source).toBe("upload");
    });
  });
});

function logicPart1({
  NEUTRAL_OPTIONS,
}: {
  NEUTRAL_OPTIONS: import("@/types/graphics/dither").DitherEffectOptions;
}) {
  describe("renderDitherImage bands", () => {
    function noisyFrame(width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
      const pixels = new Uint8ClampedArray(width * height * 4);

      for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 37 + 11) % 251;

      return pixels;
    }

    it("reports full bands plus a final partial band", () => {
      const seen: number[] = [];
      const height = DITHER_BAND_ROWS * 2 + 7;
      renderDitherImage(noisyFrame(3, height), 3, height, NEUTRAL_OPTIONS, (done) => {
        seen.push(done);
      });
      expect(seen).toEqual([DITHER_BAND_ROWS, DITHER_BAND_ROWS * 2, height]);
    });

    it("reports once for frames shorter than a band", () => {
      const seen: number[] = [];
      renderDitherImage(noisyFrame(2, 3), 2, 3, NEUTRAL_OPTIONS, (done) => {
        seen.push(done);
      });
      expect(seen).toEqual([3]);
    });

    it("renders identical bytes with and without the callback", () => {
      const height = DITHER_BAND_ROWS + 5;
      const plain = renderDitherImage(noisyFrame(4, height), 4, height, DITHER_DEFAULTS);
      let calls = 0;
      const banded = renderDitherImage(noisyFrame(4, height), 4, height, DITHER_DEFAULTS, () => {
        calls += 1;
      });
      expect(calls).toBe(2);
      expect(ditherBuffersEqual(plain, banded)).toBe(true);
    });
  });

  describe("subscribeWorkerJob", () => {
    function installFakeWorker() {
      const added: [string, unknown][] = [];
      const removed: [string, unknown][] = [];
      const worker = {
        addEventListener: (type: string, listener: unknown) => {
          added.push([type, listener]);
        },
        removeEventListener: (type: string, listener: unknown) => {
          removed.push([type, listener]);
        },
      } as unknown as Worker;

      return { worker, added, removed };
    }

    it("routes progress and result to their handlers and removes them on unsubscribe", () => {
      const { worker, added, removed } = installFakeWorker();
      const onResult = vi.fn();
      const onError = vi.fn();
      const onProgress = vi.fn();
      const unsubscribe = subscribeWorkerJob(worker, onResult, onError, onProgress);
      expect(added[0][0]).toBe("message");
      expect(added[1]).toEqual(["error", onError]);
      const dispatch = added[0][1] as (event: { data: unknown }) => void;
      dispatch({ data: { type: "progress", id: 7, done: 64, total: 130 } });
      expect(onProgress).toHaveBeenCalledTimes(1);
      expect(onResult).not.toHaveBeenCalled();
      dispatch({
        data: { type: "result", id: 7, width: 1, height: 1, pixels: new ArrayBuffer(4) },
      });
      expect(onResult).toHaveBeenCalledTimes(1);
      unsubscribe();
      expect(removed).toHaveLength(2);
    });

    it("works without a progress handler", () => {
      const { worker } = installFakeWorker();
      const onResult = vi.fn();
      const unsubscribe = subscribeWorkerJob(worker, onResult, vi.fn());
      expect(() => unsubscribe()).not.toThrow();
      expect(onResult).not.toHaveBeenCalled();
    });
  });

  describe("dither render cache", () => {
    beforeEach(() => {
      ditherRenderCache.clear();
    });

    it("returns stored entries by key", () => {
      const pixels = new Uint8ClampedArray([1, 2, 3, 255]);
      ditherRenderCache.set("k", { width: 1, height: 1, pixels });
      expect(ditherRenderCache.get("k")?.pixels).toEqual(pixels);
      expect(ditherRenderCache.get("missing")).toBeUndefined();
    });

    it("evicts the oldest entry beyond capacity", () => {
      for (let n = 0; n <= DITHER_RENDER_CACHE_CAPACITY; n++) {
        ditherRenderCache.set(`k${n}`, {
          width: 1,
          height: 1,
          pixels: new Uint8ClampedArray([n, 0, 0, 255]),
        });
      }

      expect(ditherRenderCache.get("k0")).toBeUndefined();
      expect(ditherRenderCache.get(`k${DITHER_RENDER_CACHE_CAPACITY}`)?.pixels[0]).toBe(
        DITHER_RENDER_CACHE_CAPACITY,
      );
    });

    it("round-trips a rendered image", () => {
      const source = new Uint8ClampedArray([200, 200, 200, 255]);
      const key = ditherCacheKey("r.jpg", 1, NEUTRAL_OPTIONS);
      const pixels = renderDitherImage(source, 1, 1, NEUTRAL_OPTIONS);
      ditherRenderCache.set(key, { width: 1, height: 1, pixels });
      const hit = ditherRenderCache.get(key);
      expect(hit && ditherBuffersEqual(hit.pixels, pixels)).toBe(true);
    });
  });
}

function logicPart2({
  NEUTRAL_OPTIONS,
  BW,
  grayFrame,
}: {
  NEUTRAL_OPTIONS: import("@/types/graphics/dither").DitherEffectOptions;
  BW: import("@/types/graphics/dither").DitherRGB[];
  grayFrame: (values: number[]) => Uint8ClampedArray<ArrayBuffer>;
}) {
  describe("error diffusion", () => {
    function diffusionOptions(mode: DitherEffectOptions["mode"]): DitherEffectOptions {
      return {
        ...NEUTRAL_OPTIONS,
        mode,
        strength: 1,
        palette: BW,
        paletteMix: 1,
      };
    }

    it("snaps floyd output to palette entries and preserves alpha", () => {
      const output = renderDitherImage(
        grayFrame([30, 90, 150, 220]),
        4,
        1,
        diffusionOptions("floyd"),
      );

      for (let p = 0; p < 4; p++) {
        const pixel = Array.from(output.slice(p * 4, p * 4 + 3));
        expect(pixel).toSatisfy(
          (channels: number[]) =>
            channels.every((c) => c === 0) || channels.every((c) => c === 255),
        );
        expect(output[p * 4 + 3]).toBe(255);
      }
    });

    it("preserves mid tone on flat gray", () => {
      const output = renderDitherImage(
        grayFrame(Array.from({ length: 64 }, () => 128)),
        16,
        4,
        diffusionOptions("floyd"),
      );
      let white = 0;

      for (let p = 0; p < 64; p++) {
        if (output[p * 4] === 255) white += 1;
      }

      expect(white).toBeGreaterThanOrEqual(20);
      expect(white).toBeLessThanOrEqual(44);
    });

    it("renders atkinson differently from floyd on a two-dimensional pattern", () => {
      const values: number[] = [];

      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) values.push((x * 32 + y * 17) % 256);
      }

      const floyd = renderDitherImage(grayFrame(values), 8, 8, diffusionOptions("floyd"));
      const atkinson = renderDitherImage(grayFrame(values), 8, 8, diffusionOptions("atkinson"));
      expect(ditherBuffersEqual(floyd, atkinson)).toBe(false);
    });

    it("matches plain nearest when the error scale is zero", () => {
      const output = renderDitherImage(grayFrame([200, 60]), 2, 1, {
        ...diffusionOptions("floyd"),
        strength: 0,
      });
      expect(Array.from(output)).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
    });

    it("falls back to a gray ramp without a palette", () => {
      const output = renderDitherImage(grayFrame([30, 100, 170, 230]), 4, 1, {
        ...diffusionOptions("floyd"),
        palette: [],
        paletteMix: 0,
        levels: 4,
      });

      for (let p = 0; p < 4; p++) {
        expect([0, 85, 170, 255]).toContain(output[p * 4]);
        expect(output[p * 4]).toBe(output[p * 4 + 1]);
        expect(output[p * 4 + 1]).toBe(output[p * 4 + 2]);
      }
    });
  });

  describe("ditherCacheKey", () => {
    it("changes when the source, scale, or an option changes", () => {
      const base = ditherCacheKey("a.jpg", 0.5, NEUTRAL_OPTIONS);
      expect(ditherCacheKey("b.jpg", 0.5, NEUTRAL_OPTIONS)).not.toBe(base);
      expect(ditherCacheKey("a.jpg", 0.25, NEUTRAL_OPTIONS)).not.toBe(base);
      expect(ditherCacheKey("a.jpg", 0.5, { ...NEUTRAL_OPTIONS, grain: 0.9 })).not.toBe(base);
    });
  });

  describe("ditherBuffersEqual", () => {
    it("rejects different length or content", () => {
      expect(
        ditherBuffersEqual(new Uint8ClampedArray([1, 2]), new Uint8ClampedArray([1, 2, 3])),
      ).toBe(false);
      expect(
        ditherBuffersEqual(new Uint8ClampedArray([1, 2, 3]), new Uint8ClampedArray([1, 2, 4])),
      ).toBe(false);
    });
  });

  logicPart1({ NEUTRAL_OPTIONS });
}

function logicPart3() {
  describe("extractPaletteFromPixels", () => {
    function rgba(pixels: [number, number, number][], alpha = 255): Uint8ClampedArray {
      const data = new Uint8ClampedArray(pixels.length * 4);

      for (let i = 0; i < pixels.length; i++) {
        const pixel = pixels[i];

        if (!pixel) continue;
        const [r, g, b] = pixel;
        data[i * 4] = r;
        data[i * 4 + 1] = g;
        data[i * 4 + 2] = b;
        data[i * 4 + 3] = alpha;
      }

      return data;
    }

    it("returns the single average for a solid color", () => {
      const data = rgba([
        [255, 0, 0],
        [255, 0, 0],
        [255, 0, 0],
        [255, 0, 0],
      ]);
      expect(extractPalette(data, 4)).toEqual([[255, 0, 0]]);
    });

    it("splits halves along the widest channel", () => {
      const data = rgba([
        [255, 0, 0],
        [255, 0, 0],
        [255, 0, 0],
        [255, 0, 0],
        [0, 0, 255],
        [0, 0, 255],
        [0, 0, 255],
        [0, 0, 255],
      ]);
      expect(extractPalette(data, 2)).toEqual([
        [0, 0, 255],
        [255, 0, 0],
      ]);
    });

    it("clamps the count to two through eight", () => {
      const pixels: [number, number, number][] = [];

      for (let i = 0; i < 16; i++) pixels.push([i * 16, 0, 0]);
      expect(extractPalette(rgba(pixels), 99).length).toBeLessThanOrEqual(8);
      expect(extractPalette(rgba(pixels), 0).length).toBeGreaterThanOrEqual(2);
    });

    it("skips transparent pixels and empty input", () => {
      expect(extractPalette(rgba([[255, 0, 0]]), 2)).toEqual([[255, 0, 0]]);
      expect(extractPalette(rgba([[255, 0, 0]], 0), 2)).toEqual([]);
      expect(extractPalette(new Uint8ClampedArray(0), 4)).toEqual([]);
    });

    it("drops transparent pixels mixed with opaque ones", () => {
      const data = rgba(
        [
          [255, 0, 0],
          [0, 0, 255],
        ],
        255,
      );
      data[7] = 0;
      expect(extractPalette(data, 2)).toEqual([[255, 0, 0]]);
    });

    it("returns one color for a single pixel regardless of count", () => {
      expect(extractPalette(rgba([[10, 20, 30]]), 1)).toEqual([[10, 20, 30]]);
      expect(extractPalette(rgba([[10, 20, 30]]), 8)).toEqual([[10, 20, 30]]);
    });

    it("ignores trailing bytes of a truncated row", () => {
      const full = rgba([
        [255, 0, 0],
        [255, 0, 0],
      ]);
      const truncated = full.slice(0, 7);
      expect(extractPalette(truncated, 2)).toEqual([[255, 0, 0]]);
    });

    it("caps distinct colors at eight boxes", () => {
      const pixels: [number, number, number][] = [];

      for (let i = 0; i < 16; i++) pixels.push([i * 16, 0, 0]);
      expect(extractPalette(rgba(pixels), 8)).toHaveLength(8);
    });
  });
}
