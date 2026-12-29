import { createMatch } from "@hullperse/hp_utils/match";
import type { DailyHistoryMode } from "@/types/api/daily";
import type { TranslationKey } from "@/types/core/i18n";

export const MAX_DAILY_FRAMES = 6;
export const AUDIO_SECONDS = 15;
export const CHRONOLOGY_DRAFT_WAIT_MS = 250;
export const CHRONOLOGY_DRAFT_MAX_WAIT_MS = 1000;

export const getDailyModeLabelKey = createMatch<DailyHistoryMode>().exhaustive({
  frames: "collection.game.mode.frames",
  op: "collection.game.mode.op",
  audio: "collection.game.mode.audio",
  characters: "collection.game.mode.characters",
  chronology: "collection.game.mode.chronology",
});

export const DAILY_HINT_KEYS: Record<string, TranslationKey> = {
  year: "collection.game.hint.year",
  format: "collection.game.hint.format",
  episodes: "collection.game.hint.episodes",
  studio: "collection.game.hint.studio",
  genres: "collection.game.hint.genres",
  score: "collection.game.hint.score",
  source: "collection.game.hint.source",
};
