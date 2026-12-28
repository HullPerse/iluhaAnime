export interface RawAnimeLibAnime {
  id: string;
  title: string;
  synonyms?: string[];
  cover?: string;
  banner?: string;
  description?: string;
  year?: number;
  status?: string;
  genres?: string[];
  episodeCount?: number;
  rating?: number;
  ratingVotes?: number;
  mediaType?: string;
  ageRating?: string;
  views?: number;
  anilistId?: number;
  subOrDub?: string;
  slugUrl?: string;
}

export interface RawAnimeLibEpisode {
  id: string;
  number: number;
  title?: string;
  airDate?: string;
  duration?: number;
  cover?: string;
}

export interface RawAnimeLibVariant {
  id: string;
  name: string;
  language?: string;
  separateStream?: boolean;
  player?: string;
  sourceUrl?: string;
}
