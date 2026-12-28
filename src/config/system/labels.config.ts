import type { TranslationKey } from "@/types/core/i18n";

export const statusLabels: Record<string, TranslationKey> = {
  CANCELLED: "anilist.status.CANCELLED",
  FINISHED: "anilist.status.FINISHED",
  HIATUS: "anilist.status.HIATUS",
  NOT_YET_RELEASED: "anilist.status.NOT_YET_RELEASED",
  RELEASING: "anilist.status.RELEASING",
};

export const formatLabels: Record<string, TranslationKey> = {
  MOVIE: "anilist.format.MOVIE",
  MUSIC: "anilist.format.MUSIC",
  ONA: "anilist.format.ONA",
  OVA: "anilist.format.OVA",
  SPECIAL: "anilist.format.SPECIAL",
  TV: "anilist.format.TV",
  TV_SHORT: "anilist.format.TV_SHORT",
};

export const seasonLabels: Record<string, TranslationKey> = {
  FALL: "anilist.season.FALL",
  SPRING: "anilist.season.SPRING",
  SUMMER: "anilist.season.SUMMER",
  WINTER: "anilist.season.WINTER",
};

export const characterRoleLabels: Record<string, TranslationKey> = {
  MAIN: "anilist.characters.role.main",
  SUPPORTING: "anilist.characters.role.supporting",
};

export const listStatusLabels: Record<string, TranslationKey> = {
  WATCHING: "anilist.list.status.CURRENT",
  REWATCHING: "anilist.list.status.REPEATING",
  READING: "manga.tracking.status.current",
  REREADING: "manga.tracking.status.repeating",
  COMPLETED: "anilist.list.status.COMPLETED",
  CURRENT: "anilist.list.status.CURRENT",
  DROPPED: "anilist.list.status.DROPPED",
  PAUSED: "anilist.list.status.PAUSED",
  PLANNING: "anilist.list.status.PLANNING",
  REPEATING: "anilist.list.status.REPEATING",
};

const listStatusOrder: readonly [
  "CURRENT",
  "COMPLETED",
  "DROPPED",
  "PAUSED",
  "PLANNING",
  "REPEATING",
] = ["CURRENT", "COMPLETED", "DROPPED", "PAUSED", "PLANNING", "REPEATING"];

export const listStatusOptions = listStatusOrder.map((value) => ({
  label: listStatusLabels[value],
  value,
}));
