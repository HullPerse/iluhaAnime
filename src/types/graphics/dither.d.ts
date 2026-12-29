import type { Ref } from "react";

import type { TranslationKey } from "@/types/core/i18n";

export type DitherRGB = [number, number, number];

export type DitherMode = "ordered" | "floyd" | "atkinson";

export type DitherMatrix = "bayer4" | "bayer8" | "blue64";

export interface DitherEffectOptions {
  mode: DitherMode;
  matrix: DitherMatrix;
  strength: number;
  levels: number;

  palette: DitherRGB[];
  paletteMix: number;
  monochrome: boolean;

  contrast: number;
  grain: number;

  halftone: number;
  dotSize: number;
  dotSoftness: number;
  glyphs: number;
  glyphSize: number;

  scanlines: number;
  chromatic: number;
  barrel: number;
  vignette: number;
}

export interface DitherCanvasProps extends Partial<DitherEffectOptions> {
  src: string;
  className?: string;
  imageFit?: "cover" | "contain";
  ariaLabel?: string;
  capToDisplay?: boolean;
  displayScale?: number;
  maxLongSide?: number;
  onError?: (message: string) => void;
  onReady?: () => void;
  onProgress?: (doneRows: number, totalRows: number) => void;
  ref?: Ref<HTMLCanvasElement>;
  scale?: number;
}

export type DitherCanvasOptions = Pick<
  DitherCanvasProps,
  "onError" | "onReady" | "onProgress" | "ref" | "scale" | keyof DitherEffectOptions
>;

export interface DitherCacheEntry {
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

export interface DitherWorkerRequest {
  type: "render";
  id: number;
  width: number;
  height: number;
  pixels: ArrayBuffer;
  options: DitherEffectOptions;
}

export interface DitherWorkerResponse {
  type: "result";
  id: number;
  width: number;
  height: number;
  pixels: ArrayBuffer;
}

export interface DitherWorkerProgress {
  type: "progress";
  id: number;
  done: number;
  total: number;
}

export type DitherPalettePresetId =
  | "original"
  | "mono"
  | "gameboy"
  | "pico8"
  | "gray"
  | "amber"
  | "ink"
  | "vapor";

export interface DitherPalettePreset {
  id: DitherPalettePresetId;
  colors: DitherRGB[];
}

export type DitherPresetId =
  | "none"
  | "natural"
  | "classic"
  | "gameboy"
  | "duotone"
  | "print"
  | "crt"
  | "glyphs"
  | "onebit"
  | "onebitAtkinson"
  | "newsprint"
  | "photo";

export interface DitherPreset {
  id: DitherPresetId;
  options: DitherEffectOptions;
  scale?: number;
}

export type DitherSliderField = Exclude<
  keyof DitherEffectOptions,
  "palette" | "matrix" | "mode" | "monochrome"
>;

export type DitherStatus = "loading" | "ready" | "error";

export interface DitherSliderDef {
  field: DitherSliderField;
  min: number;
  max: number;
  step: number;
}

export interface DitherSliderGroup {
  title: TranslationKey;
  fields: readonly DitherSliderField[];
}
