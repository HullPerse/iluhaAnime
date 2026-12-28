import { createMatch } from "@hullperse/hp_utils/match";
import type {
  CompareDiffKind,
  CompareMetric,
  CompareSort,
  CompareVerdict,
} from "@/types/core/compare";
import type { CompareTab } from "@/types/anilist/compare";

export const COMPARE_WEIGHTS = {
  gap: 0.4,
  rank: 0.4,
  direction: 0.2,
};

export const COMPARE_VERDICT_THRESHOLDS = {
  identical: 85,
  close: 65,
  mixed: 40,
};

export const COMPARE_LOW_CONFIDENCE_SCORED = 5;
export const COMPARE_HIGH_CONFIDENCE_SCORED = 20;
export const COMPARE_MIN_RANK_SAMPLES = 3;
export const COMPARE_MIN_DIRECTION_PAIRS = 3;

export const COMPARE_DIFF_DEFAULT_THRESHOLD = 1;

const COMPARE_SORTS: readonly CompareSort[] = ["gap", "close", "title", "mine", "friend"];

export const getCompareTabKey = createMatch<"shared" | "mine">().exhaustive({
  shared: "anilist.compare.shared",
  mine: "anilist.compare.only.mine",
});

export const getCompareSortKey = createMatch<CompareSort>().exhaustive({
  gap: "anilist.compare.sort.gap",
  close: "anilist.compare.sort.close",
  title: "anilist.compare.sort.title",
  mine: "anilist.compare.sort.mine",
  friend: "anilist.compare.sort.friend",
});

export const getCompareSortsForTab = createMatch<CompareTab>().exhaustive({
  shared: COMPARE_SORTS,
  mine: ["title", "mine"],
  friend: ["title", "friend"],
});

export const getCompareVerdictKey = createMatch<CompareVerdict>().exhaustive({
  identical: "anilist.compare.verdict.identical",
  close: "anilist.compare.verdict.close",
  mixed: "anilist.compare.verdict.mixed",
  opposite: "anilist.compare.verdict.opposite",
  unknown: "anilist.compare.verdict.unknown",
});

export const getCompareConfidenceKey = createMatch<"medium" | "high">().exhaustive({
  medium: "anilist.compare.confidence.medium",
  high: "anilist.compare.confidence.high",
});

export const getCompareMetricKey = createMatch<CompareMetric>().exhaustive({
  delta: "anilist.compare.metric.delta",
  iluha: "anilist.compare.metric.iluha",
  mal: "anilist.compare.metric.mal",
});

export const getDiffSymbol = createMatch<CompareDiffKind>().exhaustive({
  same: "=",
  close: "~",
  far: "!",
  unknown: "",
});

export const getDiffClass = createMatch<CompareDiffKind>().exhaustive({
  same: "text-hint",
  close: "text-success",
  far: "text-destructive",
  unknown: "text-hint",
});

export const getDiffBorder = createMatch<CompareDiffKind>().exhaustive({
  same: "border-l-hint",
  close: "border-l-success",
  far: "border-l-destructive",
  unknown: "border-l-transparent",
});
