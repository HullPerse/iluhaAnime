import type { SearchAnimeSuggestion } from "@/types/search/search";

import type { CorrectionEvidence, CorrectionReason, SpellWordSpan } from "@/types/search/search";

export interface ParsedTitleAttributes {
  season: number | null;
  episode: number | null;
  year: number | null;
  remainder: string;
  markers: string[];
  explicit: boolean;
}

export interface TitleHypothesis {
  animeId: number | null;
  title: string;
  season: number | null;
  episode: number | null;
  year: number | null;
  remainder: string;
  score: number;
}

export interface SpellingWithReason {
  correction: string;
  reason: CorrectionReason;
  evidence: CorrectionEvidence;
  spans?: SpellWordSpan[];
  titleId?: number;
  confidence?: number;
}

export interface SpellingOptions {
  history?: string[];
  animeIndex?: SearchAnimeSuggestion[];
  extraValues?: { value: string }[];
  symSpell?: boolean;
}

export interface FlatTitle {
  normalized: string;
  display: string;
  words: string[];
  animeId: number;
  bonus: number;
  popularity: number;
}

export interface ScoredCorrection {
  text: string;
  normalized: string;
  score: number;
  animeId: number | null;
}

export interface PickedCorrection {
  picked: ScoredCorrection;
  source: ScoredCorrection[];
  layout: boolean;
  flipped: string;
}
