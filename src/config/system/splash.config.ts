import { createMatch } from "@hullperse/hp_utils/match";
import type { SplashStage } from "@/types/core/splash";

export const getSplashStageMark = createMatch<SplashStage["status"]>().exhaustive({
  active: "[ ] ",
  degraded: "[!] ",
  done: "[x] ",
  pending: "[ ] ",
});

export const getSplashStageSuffix = createMatch<SplashStage["status"]>().exhaustive({
  active: "",
  degraded: " Failed",
  done: " Done",
  pending: "",
});
