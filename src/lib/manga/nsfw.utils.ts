import type { MangaSourceNsfw } from "@/types/manga/source";
import type { MangaSource } from "@/api/manga.api";

export function sourceShowsNsfw(bySource: MangaSourceNsfw, source: MangaSource): boolean {
  return bySource[source] === true;
}

/** Rx results are a stricter gate than 18+: both switches must be on. */
export function sourceShowsRx(
  bySource: MangaSourceNsfw,
  nsfwBySource: MangaSourceNsfw,
  source: MangaSource,
): boolean {
  return sourceShowsNsfw(nsfwBySource, source) && bySource[source] === true;
}

export function mangaRatingVisible(
  rating: string | null | undefined,
  bySource: MangaSourceNsfw,
  source: MangaSource,
): boolean {
  return rating !== "pornographic" || sourceShowsNsfw(bySource, source);
}

export function mangaRatingShown(
  rating: string | null | undefined,
  nsfwBySource: MangaSourceNsfw,
  rxBySource: MangaSourceNsfw,
  source: MangaSource,
): boolean {
  return (
    rating !== "pornographic" ||
    (source === "ranobelib"
      ? sourceShowsNsfw(nsfwBySource, source)
      : sourceShowsRx(rxBySource, nsfwBySource, source))
  );
}

export function mangaRatingMosaic(
  rating: string | null | undefined,
  bySource: MangaSourceNsfw,
  source: MangaSource,
): boolean {
  return (
    (rating === "suggestive" || rating === "pornographic") && !sourceShowsNsfw(bySource, source)
  );
}
