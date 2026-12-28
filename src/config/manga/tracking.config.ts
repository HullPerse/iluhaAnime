import type { TranslationKey } from "@/types/core/i18n";

export const mangaListStatuses: readonly (readonly [string, TranslationKey])[] = [
  ["CURRENT", "manga.tracking.status.current"],
  ["COMPLETED", "manga.tracking.status.completed"],
  ["PLANNING", "manga.tracking.status.planning"],
  ["PAUSED", "manga.tracking.status.paused"],
  ["DROPPED", "manga.tracking.status.dropped"],
  ["REPEATING", "manga.tracking.status.repeating"],
];
