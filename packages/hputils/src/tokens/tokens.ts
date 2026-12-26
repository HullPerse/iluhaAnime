import { TOKENS_DATA } from "./tokens.data.ts";

export const RELEASE_GROUPS = TOKENS_DATA.RELEASE_GROUPS as readonly string[];
export const TRACK_STUDIOS = TOKENS_DATA.TRACK_STUDIOS as readonly string[];
export const STREAM_SERVICES = TOKENS_DATA.STREAM_SERVICES as readonly string[];
export const SERVICE_ALIASES = TOKENS_DATA.SERVICE_ALIASES as Readonly<Record<string, string>>;
export const SOURCES = TOKENS_DATA.SOURCES as readonly string[];
export const VIDEO_CODECS = TOKENS_DATA.VIDEO_CODECS as readonly string[];
export const AUDIO_TERMS = TOKENS_DATA.AUDIO_TERMS as readonly string[];
export const LANGS = TOKENS_DATA.LANGS as readonly string[];
export const LANG_ALIASES = TOKENS_DATA.LANG_ALIASES as Readonly<Record<string, string>>;
export const SUB_FORMATS = TOKENS_DATA.SUB_FORMATS as readonly string[];
export const SUB_VARIANTS = TOKENS_DATA.SUB_VARIANTS as readonly string[];
export const EDITION_TAGS = TOKENS_DATA.EDITION_TAGS as readonly string[];

/** Dub markers that only make sense next to an audio track. */
export const DUB_MARKERS = ["DUB", "MVO", "VO"] as const;

export const TYPE_MARKERS = TOKENS_DATA.TYPE_MARKERS as readonly string[];
export const IGNORE_SUFFIXES = TOKENS_DATA.IGNORE_SUFFIXES as readonly string[];
export const VIDEO_EXTS = TOKENS_DATA.VIDEO_EXTS as readonly string[];
export const SUBTITLE_EXTS = TOKENS_DATA.SUBTITLE_EXTS as readonly string[];
export const AUDIO_EXTS = TOKENS_DATA.AUDIO_EXTS as readonly string[];
export const SEARCH_ALIASES = TOKENS_DATA.SEARCH_ALIASES as unknown as ReadonlyArray<
  readonly [string, string]
>;
export const KNOWN_ARCS = TOKENS_DATA.KNOWN_ARCS as readonly string[];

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
