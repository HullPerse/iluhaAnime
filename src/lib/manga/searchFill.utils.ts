import { EXPANDED_SEARCH_MAX, SOURCE_PREVIEW_SIZE } from "@/config/manga/search.config";

const NAV_WIDTH = 240;
const HEADER_HEIGHT = 200;
const CARD_MIN_WIDTH = 152;
const CARD_ROW_HEIGHT = 236;

/**
 * Fills the visible card grid when a source search is expanded instead of keeping
 * the small preview page size. The result is quantized by whole rows so a window
 * resize does not refetch on every pixel.
 */
export function expandedMangaSearchLimit(width: number, height: number): number {
  const columns = Math.max(1, Math.floor((width - NAV_WIDTH) / CARD_MIN_WIDTH));
  const rows = Math.max(1, Math.ceil((height - HEADER_HEIGHT) / CARD_ROW_HEIGHT));

  return Math.min(EXPANDED_SEARCH_MAX, Math.max(SOURCE_PREVIEW_SIZE, columns * rows + columns));
}
