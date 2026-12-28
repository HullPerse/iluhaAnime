import { AUDIO_EXTS, SUBTITLE_EXTS, VIDEO_EXTS } from "../tokens/tokens.ts";
import type { MediaNameToken } from "../types/player/media.d.ts";

const KNOWN_EXTS = new Set(
  [...VIDEO_EXTS, ...SUBTITLE_EXTS, ...AUDIO_EXTS].map((ext) => ext.toLowerCase()),
);

/** Splits a known media extension from a file name; unknown extensions stay in the stem. */
export function stripMediaExtension(filename: string): {
  stem: string;
  ext: string | null;
} {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return { stem: filename, ext: null };
  const ext = filename.slice(dot + 1).toLowerCase();
  if (!KNOWN_EXTS.has(ext)) return { stem: filename, ext: null };

  return { stem: filename.slice(0, dot), ext };
}

const DASH_RX = /[\u2010-\u2015\u2212]/g;

const PLAIN_SPLIT_RX = /-(?!\d)|(?<!\d)-|[ ._]+/;

function splitPlain(chunk: string): string[] {
  return chunk.split(PLAIN_SPLIT_RX).filter((part) => part.length > 0);
}

/** Replaces Unicode dashes with ASCII hyphens. */
export function normalizeMediaDashes(text: string): string {
  return text.replace(DASH_RX, "-");
}

/** Splits a stem into plain, bracket, and parenthesis tokens. */
export function tokenizeMediaName(stem: string): MediaNameToken[] {
  const normalized = normalizeMediaDashes(stem);
  const tokens: MediaNameToken[] = [];
  const groupRx = /\[([^\]]*)\]|\(([^)]*)\)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = groupRx.exec(normalized)) !== null) {
    for (const part of splitPlain(normalized.slice(last, match.index))) {
      tokens.push({ value: part, enclosed: "plain" });
    }
    const inner = (match[1] ?? match[2] ?? "").trim();
    if (inner) {
      tokens.push({ value: inner, enclosed: match[1] !== undefined ? "bracket" : "paren" });
    }
    last = match.index + match[0].length;
  }
  for (const part of splitPlain(normalized.slice(last))) {
    tokens.push({ value: part, enclosed: "plain" });
  }

  return tokens;
}
