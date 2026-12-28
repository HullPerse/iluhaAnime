import type { StreamingAnime, StreamingEpisode, StreamVariant } from "@/types/player/stream";

export type RawAnimeLibAnime = Pick<StreamingAnime, "id" | "title"> &
  Partial<Omit<StreamingAnime, "id" | "title">>;

export type RawAnimeLibEpisode = StreamingEpisode;

export type RawAnimeLibVariant = Pick<StreamVariant, "id" | "name"> &
  Partial<Omit<StreamVariant, "id" | "name">>;
