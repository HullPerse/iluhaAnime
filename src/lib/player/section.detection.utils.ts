import { parseMediaPath } from "@hullperse/hp_utils/media/parse";

import type { PlaylistEntry } from "@/types/player/playback";

const GENERIC_FOLDER_TOKENS = new Set([
  "season",
  "seasons",
  "s",
  "part",
  "parts",
  "pt",
  "the",
  "сезон",
  "сезоны",
  "часть",
  "части",
]);

export function sectionParent(path: string): string {
  return path.replace(/[/\\][^/\\]+$/, "").toLowerCase();
}

function tokens(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function folderTokens(path: string): string[] {
  const segments = path
    .replace(/[/\\][^/\\]+$/, "")
    .split(/[/\\]/)
    .filter(Boolean);

  return tokens(segments.at(-1) ?? "");
}

function parsedTitle(path: string): { title: string; season?: number } {
  const parsed = parseMediaPath(path);

  return {
    title: (parsed.title || parsed.searchTitle).trim(),
    season: parsed.season,
  };
}

function commonPrefixLength(left: string[], right: string[]): number {
  let index = 0;

  while (index < left.length && index < right.length && left[index] === right[index]) {
    index += 1;
  }

  return index;
}

function isTokenPrefix(prefix: string[], value: string[]): boolean {
  return (
    prefix.length > 0 &&
    prefix.length <= value.length &&
    prefix.every((token, index) => token === value[index])
  );
}

export function sameAnime(currentPath: string, neighborPath: string): boolean {
  if (sectionParent(currentPath) !== sectionParent(neighborPath)) return false;

  const current = parsedTitle(currentPath);
  const neighbor = parsedTitle(neighborPath);

  if (!current.title || !neighbor.title) return true;

  if (current.season !== undefined && neighbor.season !== undefined) {
    if (current.season !== neighbor.season) return false;
  }

  const left = tokens(current.title);
  const right = tokens(neighbor.title);

  if (left.length === 0 || right.length === 0) return true;

  if (isTokenPrefix(left, right) || isTokenPrefix(right, left)) return true;

  const prefix = commonPrefixLength(left, right);

  if (prefix === 0) return false;

  const folder = folderTokens(currentPath);
  const meaningfulFolder = folder.filter(
    (token) => !GENERIC_FOLDER_TOKENS.has(token) && !/^\d+$/.test(token),
  );

  if (folder.length > 0 && meaningfulFolder.length === 0) return prefix >= 1;

  const condition =
    folder.length > 0 &&
    prefix >= folder.length &&
    isTokenPrefix(folder, left) &&
    isTokenPrefix(folder, right);

  if (condition) {
    return true;
  }

  return prefix >= 2;
}

export function pickNeighbor(
  entries: PlaylistEntry[],
  playlistIndex: number,
  currentPath: string,
): PlaylistEntry | undefined {
  for (let distance = 1; distance < entries.length; distance += 1) {
    const candidates = [entries[playlistIndex + distance], entries[playlistIndex - distance]];

    for (const entry of candidates) {
      if (!entry) continue;

      if (entry.filename.toLowerCase() === currentPath.toLowerCase()) continue;

      if (sameAnime(currentPath, entry.filename)) return entry;
    }
  }

  return undefined;
}
