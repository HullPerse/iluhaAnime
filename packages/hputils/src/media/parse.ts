import { createLruCache } from "../lru.cache/lru.cache.ts";
import { clearResolveCache, resolveMediaFile } from "./media.resolve.ts";
import type { MediaFileParse } from "../types/player/media.d.ts";

const MAX_MEDIA_PARSE_CACHE = 8000;
const parseCache = createLruCache<string, MediaFileParse>(MAX_MEDIA_PARSE_CACHE);

/** Parses a file name with folder hints; results are cached by directory and name. */
export function parseMediaFile(dir: string | null, file: string): MediaFileParse {
  const key = `${dir ?? ""}\n${file}`;
  const cached = parseCache.get(key);
  if (cached !== undefined) return cached;
  const parsed = resolveMediaFile(dir, file);
  parseCache.set(key, parsed);

  return parsed;
}

/** Returns the last path segment for Windows and POSIX paths. */
export function fileNameFromPath(p: string): string {
  const slash = p.lastIndexOf("/");
  const backslash = p.lastIndexOf("\\");
  const cut = Math.max(slash, backslash);
  if (cut === -1) return p;
  const name = p.slice(cut + 1);

  return name || p;
}

/** Returns the lowercased extension without the dot, or an empty string. */
export function mediaFileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot === -1) return "";

  return name.slice(dot + 1).toLowerCase();
}

/** Checks a file name against a set of track extensions. */
export function isTrackFileName(name: string, trackExts: Set<string>): boolean {
  const ext = mediaFileExtension(name);

  return ext !== "" && trackExts.has(ext);
}

/** Checks a path against a list of video extensions. */
export function isVideoFileName(name: string, extensions: readonly string[]): boolean {
  const base = fileNameFromPath(name).toLowerCase();

  return extensions.some((extension) => base.endsWith(`.${extension.toLowerCase()}`));
}

/** Parses a full path by splitting it into directory and file name. */
export function parseMediaPath(fullPath: string): MediaFileParse {
  const normalized = fullPath.replaceAll(/\\/g, "/");
  const cut = normalized.lastIndexOf("/");
  const file = cut === -1 ? normalized : normalized.slice(cut + 1);
  const dir = cut === -1 ? null : normalized.slice(0, cut) || null;

  return parseMediaFile(dir, file);
}

/** Clears the parse and resolve caches; pure token caches stay bounded by their LRU limits. */
export function clearMediaParseCache(): void {
  parseCache.clear();
  clearResolveCache();
}
