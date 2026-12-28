import { createMatch } from "@hullperse/hp_utils/match";
import type { MangaSource } from "@/api/manga.api";
import type { MangaLibDomain } from "@/types/ui/settings";

const getSourceOrigin = createMatch<Exclude<MangaSource, "mangalib">>().exhaustive({
  mangadex: "https://mangadex.org",
  readmanga: "https://a.zazaza.me",
  selfmanga: "https://1.selfmanga.live",
  asurascans: "https://asurascans.com",
  asurascansmy: "https://asurascans.my",
  wamanga: "https://wamanga.ru",
  mangapill: "https://mangapill.com",
  ranobelib: "https://ranobelib.me",
});

const getTitlePath = createMatch<MangaSource>().exhaustive({
  mangalib: "/ru/manga/",
  mangadex: "/title/",
  readmanga: "/",
  selfmanga: "/",
  asurascans: "/comics/",
  asurascansmy: "/content/",
  wamanga: "/",
  mangapill: "/manga/",
  ranobelib: "/ru/book/",
});

export function mangaSourceOrigin(source: MangaSource, domain: MangaLibDomain): string {
  return source === "mangalib" ? `https://${domain}` : getSourceOrigin(source);
}

export function mangaTitleUrl(
  source: MangaSource,
  id: string,
  domain: MangaLibDomain,
  webUrl?: string | null,
): string | null {
  if (source === "wamanga") return webUrl ?? null;

  if (!/^[a-z0-9_-]{1,160}$/i.test(id)) return null;

  return `${mangaSourceOrigin(source, domain)}${getTitlePath(source)}${id}`;
}
