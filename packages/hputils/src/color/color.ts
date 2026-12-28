import { isFiniteNumber, isNaN } from "../is/is.ts";
import { createDispatch } from "../match/match.ts";
import { clamp } from "../math/math.ts";
import type {
  ChannelFormat,
  ChannelValues,
  ColorFormat,
  HSL,
  HSV,
  RGB,
} from "../types/core/color.d.ts";

/** Inclusive maximum channel values for the supported color formats. */
export const COLOR_CHANNEL_LIMITS: Readonly<
  Record<ChannelFormat, readonly [number, number, number]>
> = {
  hsl: [360, 100, 100],
  rgb: [255, 255, 255],
};

const HUE_MAP: [number, number, number][] = [
  [0, 1, 2],
  [1, 0, 2],
  [2, 0, 1],
  [2, 1, 0],
  [1, 2, 0],
  [0, 2, 1],
];

const toHex = (value: number): string =>
  clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");

const normalizeHue = (hue: number): number => (hue + 360) % 360;

const getHueValues = (c: number, x: number, h: number): number[] => {
  const values = [c, x, 0];
  const [ri, gi, bi] = HUE_MAP[Math.min(5, Math.floor(h / 60))];

  return [values[ri], values[gi], values[bi]];
};

const getHue = (rn: number, gn: number, bn: number, max: number, delta: number): number => {
  if (max === rn) return normalizeHue(60 * (((gn - bn) / delta) % 6));
  if (max === gn) return normalizeHue(60 * ((bn - rn) / delta + 2));

  return normalizeHue(60 * ((rn - gn) / delta + 4));
};

const chromaToRgb = (c: number, x: number, m: number, h: number): RGB => {
  const [r, g, b] = getHueValues(c, x, h);

  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
};

const hsvToRgb = ({ h, s, v }: HSV): RGB => {
  const sat = s / 100;
  const val = v / 100;

  const c = val * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = val - c;

  return chromaToRgb(c, x, m, h);
};

const rgbToHsv = ({ r, g, b }: RGB): HSV => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const h = delta === 0 ? 0 : getHue(rn, gn, bn, max, delta);
  const s = max === 0 ? 0 : delta / max;

  return {
    h,
    s: s * 100,
    v: max * 100,
  };
};

const hsvToHsl = ({ h, s, v }: HSV): HSL => {
  const value = v / 100;
  const lightness = value * (1 - s / 200);
  const range = Math.min(lightness, 1 - lightness);
  const saturation = range === 0 ? 0 : (value - lightness) / range;

  return { h: Math.round(h), s: Math.round(saturation * 100), l: Math.round(lightness * 100) };
};

/** Formats RGB as uppercase six-digit hex, rounding and clamping channels to bytes. */
export const rgbToHex = ({ r, g, b }: RGB): string =>
  `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();

/** Converts a packed 0x00BBGGRR color to hex. */
export function packedRgbToHex(value: number): string {
  const packed = ((value & 0xff) << 16) | (value & 0xff00) | ((value >>> 16) & 0xff);

  return `#${packed.toString(16).padStart(6, "0").toUpperCase()}`;
}

/** Parses three- or six-digit hex with an optional #. Invalid colors return null. */
export const hexToRgb = (hex: string): RGB | null => {
  let value = hex.trim().replace(/^#/u, "");

  if (value.length === 3) {
    value = value.replace(/./gu, "$&$&");
  }

  if (!/^[\da-f]{6}$/iu.test(value)) return null;

  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
};

function linearChannel(channel: number) {
  const value = channel / 255;

  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Chooses black or white from a hex background's relative luminance. Invalid hex returns undefined. */
export function foregroundColor(background: string) {
  const rgb = hexToRgb(background);
  if (!rgb) return undefined;

  const luminance =
    0.2126 * linearChannel(rgb.r) + 0.7152 * linearChannel(rgb.g) + 0.0722 * linearChannel(rgb.b);

  return luminance > 0.179 ? "#000" : "#FFF";
}

/** Converts degree and percentage HSV channels to uppercase six-digit hex. */
export const hsvToHex = (hsv: HSV): string => rgbToHex(hsvToRgb(hsv));

/** Converts valid three- or six-digit hex to HSV in degrees and percentages. Invalid hex returns null. */
export const hexToHsv = (hex: string): HSV | null => {
  const rgb = hexToRgb(hex);

  if (!rgb) return null;

  return rgbToHsv(rgb);
};

const hslToHsv = (h: number, s: number, l: number) => {
  const saturation = s / 100;
  const lightness = l / 100;

  const value = lightness + saturation * Math.min(lightness, 1 - lightness);
  const hsvSaturation = value === 0 ? 0 : (2 * (value - lightness)) / value;

  return {
    h,
    s: hsvSaturation * 100,
    v: value * 100,
  };
};

/** Projects HSV to whole-number RGB or HSL strings in display order, without unit suffixes. */
export const hsvToChannelStrings = (hsv: HSV, format: ChannelFormat): ChannelValues => {
  if (format === "rgb") {
    const { r, g, b } = hsvToRgb(hsv);

    return [String(r), String(g), String(b)];
  }

  const { h, s, l } = hsvToHsl(hsv);

  return [String(h), String(s), String(l)];
};

/** Coerces a channel string to a number, truncates toward zero and maps NaN to zero. */
export const parseChannel = (value: string): number => {
  const parsed = Math.trunc(Number(value));

  return isNaN(parsed) ? 0 : parsed;
};

/** Normalizes a channel to a decimal string within zero and the supplied upper bound. */
export const cleanChannel = (value: string, max: number): string => {
  return String(clamp(parseChannel(value), 0, max));
};

/** Normalizes the three displayed inputs using the limits of the selected channel format. */
export function cleanChannels(values: ChannelValues, format: ChannelFormat): ChannelValues {
  const [first, second, third] = COLOR_CHANNEL_LIMITS[format];

  return [
    cleanChannel(values[0], first),
    cleanChannel(values[1], second),
    cleanChannel(values[2], third),
  ];
}

/** Reads the first three channel inputs from pasted text and clamps them for the selected format. Fewer than three inputs return null. */
export function parseChannelPaste(text: string, format: ChannelFormat): ChannelValues | null {
  const numbers = text
    .replaceAll(/[^0-9.,\s]/gu, " ")
    .split(/[\s,]+/u)
    .filter(Boolean)
    .slice(0, 3)
    .map(parseChannel);
  if (numbers.length !== 3) return null;

  const channels = COLOR_CHANNEL_LIMITS[format];

  return [
    String(clamp(numbers[0], 0, channels[0])),
    String(clamp(numbers[1], 0, channels[1])),
    String(clamp(numbers[2], 0, channels[2])),
  ];
}

const channelsToHsv = (format: ChannelFormat, a: number, b: number, c: number): HSV => {
  if (format === "hsl") {
    return hslToHsv(clamp(a, 0, 360), clamp(b, 0, 100), clamp(c, 0, 100));
  }

  return rgbToHsv({
    r: clamp(a, 0, 255),
    g: clamp(b, 0, 255),
    b: clamp(c, 0, 255),
  });
};

/** Parses editable channel strings, clamps them to the selected format and converts to HSV. */
export const channelStringsToHsv = (format: ChannelFormat, channels: ChannelValues): HSV =>
  channelsToHsv(
    format,
    parseChannel(channels[0]),
    parseChannel(channels[1]),
    parseChannel(channels[2]),
  );

const renderColor = createDispatch<[hsv: HSV], string, ColorFormat>()
  .cases({
    hex: hsvToHex,
    rgb: (hsv) => {
      const [red, green, blue] = hsvToChannelStrings(hsv, "rgb");

      return `rgb(${red}, ${green}, ${blue})`;
    },
    hsl: (hsv) => {
      const [hue, saturation, lightness] = hsvToChannelStrings(hsv, "hsl");

      return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
    },
  })
  .exhaustive();

/**
 * Serializes HSV as uppercase hex, rgb() or hsl() for clipboard and CSS input.
 * @example
 * formatColor({ h: 0, s: 100, v: 100 }, "hsl"); // "hsl(0, 100%, 50%)"
 */
export const formatColor = (hsv: HSV, format: ColorFormat): string => renderColor(format, hsv);

const parseNumber = (value: string): number =>
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(value) ? Number(value) : NaN;

/**
 * Parses hex or an RGB/HSL triplet, with commas or whitespace between channels.
 * RGB/HSL may be wrapped in the matching function. HSL accepts deg and % units.
 * Out-of-range channels are clamped. Invalid syntax and alpha channels return null.
 */
export const parseColor = (input: string, format: ColorFormat): HSV | null => {
  const value = input.trim();

  if (format === "hex") return hexToHsv(value);

  const prefix = `${format}(`;
  const body =
    value.toLowerCase().startsWith(prefix) && value.endsWith(")")
      ? value.slice(prefix.length, -1).trim()
      : value;
  const channels = body.includes(",")
    ? body.split(",").map((part) => part.trim())
    : body.split(/\s+/u);
  if (channels.length !== 3) return null;

  const [first, second, third] = channels;
  const numbers =
    format === "hsl"
      ? [first.replace(/deg$/iu, ""), second.replace(/%$/u, ""), third.replace(/%$/u, "")].map(
          parseNumber,
        )
      : channels.map(parseNumber);
  if (!numbers.every(isFiniteNumber)) return null;

  return channelsToHsv(format, numbers[0], numbers[1], numbers[2]);
};

/**
 * Interpolates RGB channels and returns an rgb() string.
 * @param from Color at t = 0.
 * @param to Color at t = 1.
 * @param t Blend weight clamped to the interval from zero to one.
 */
export const mixColors = (from: RGB, to: RGB, t: number): string => {
  const k = clamp(t, 0, 1);
  const r = Math.round(from.r + (to.r - from.r) * k);
  const g = Math.round(from.g + (to.g - from.g) * k);
  const b = Math.round(from.b + (to.b - from.b) * k);

  return `rgb(${r}, ${g}, ${b})`;
};

export type {
  RGB,
  HSV,
  HSL,
  ColorFormat,
  ChannelFormat,
  ChannelValues,
} from "../types/core/color.d.ts";
