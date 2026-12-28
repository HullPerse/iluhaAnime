import type { MangaSourceEntry } from "@/types/manga/source";

export const mangaSources: readonly MangaSourceEntry[] = [
  { id: "mangalib", name: "MangaLib", language: "RU", catalog: true },
  { id: "mangadex", name: "MangaDex", language: "RU / EN", catalog: true },
  { id: "readmanga", name: "ReadManga", language: "RU", catalog: true },
  { id: "selfmanga", name: "SelfManga", language: "RU", catalog: true },
  { id: "asurascans", name: "AsuraScans", language: "EN", catalog: true },
  { id: "asurascansmy", name: "AsuraScans (my)", language: "EN", catalog: true },
  { id: "wamanga", name: "WaManga", language: "RU", catalog: true },
  { id: "mangapill", name: "MangaPill", language: "EN", catalog: true },
  { id: "ranobelib", name: "RanobeLib", language: "RU", catalog: true },
];
