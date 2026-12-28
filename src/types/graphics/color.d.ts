import type { RGB } from "@hullperse/hp_utils/types";

export type { RGB, HSV, HSL, ColorFormat, ChannelFormat } from "@hullperse/hp_utils/types";

export interface RGBA extends RGB {
  a: number;
}

export type HexType = `#${string}`;
