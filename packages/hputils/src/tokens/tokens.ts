import { TOKENS_DATA } from "./tokens.data.ts";

export const RELEASE_GROUPS: readonly string[] = TOKENS_DATA.RELEASE_GROUPS;
export const TRACK_STUDIOS: readonly string[] = TOKENS_DATA.TRACK_STUDIOS;
export const STREAM_SERVICES: readonly string[] = TOKENS_DATA.STREAM_SERVICES;
export const SERVICE_ALIASES: Readonly<Record<string, string>> = TOKENS_DATA.SERVICE_ALIASES;
export const SOURCES: readonly string[] = TOKENS_DATA.SOURCES;
export const VIDEO_CODECS: readonly string[] = TOKENS_DATA.VIDEO_CODECS;
export const AUDIO_TERMS: readonly string[] = TOKENS_DATA.AUDIO_TERMS;
export const LANGS: readonly string[] = TOKENS_DATA.LANGS;
export const LANG_ALIASES: Readonly<Record<string, string>> = TOKENS_DATA.LANG_ALIASES;
export const SUB_FORMATS: readonly string[] = TOKENS_DATA.SUB_FORMATS;
export const SUB_VARIANTS: readonly string[] = TOKENS_DATA.SUB_VARIANTS;
export const EDITION_TAGS: readonly string[] = TOKENS_DATA.EDITION_TAGS;

/** Dub markers that only make sense next to an audio track. */
export const DUB_MARKERS: readonly ["DUB", "MVO", "VO"] = ["DUB", "MVO", "VO"];

export const TYPE_MARKERS: readonly string[] = TOKENS_DATA.TYPE_MARKERS;
export const IGNORE_SUFFIXES: readonly string[] = TOKENS_DATA.IGNORE_SUFFIXES;
export const VIDEO_EXTS: readonly string[] = TOKENS_DATA.VIDEO_EXTS;
export const SUBTITLE_EXTS: readonly string[] = TOKENS_DATA.SUBTITLE_EXTS;
export const AUDIO_EXTS: readonly string[] = TOKENS_DATA.AUDIO_EXTS;
export const SEARCH_ALIASES = TOKENS_DATA.SEARCH_ALIASES as unknown as readonly (readonly [
  string,
  string,
])[];
export const KNOWN_ARCS: readonly string[] = TOKENS_DATA.KNOWN_ARCS;

/** Lowercased arc names mapped to their canonical spelling. */
export const KNOWN_ARC_MAP: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const arc of KNOWN_ARCS) {
    map.set(arc.toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim(), arc);
  }

  return map;
})();

export const SEASON_EPISODE_RX = /S(\d{1,2})E(\d{1,4})/i;
export const OF_TOTAL_RX = /(\d{1,4})_of_(\d{1,4})/i;
export const LEADING_NUMBER_RX = /^(\d{1,4})\.\s*(.+)$/;
export const CRC32_RX = /\[([0-9A-Fa-f]{8})\]/;
