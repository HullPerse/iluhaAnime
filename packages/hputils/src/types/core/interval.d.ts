import type { ScheduledTask } from "./shared.d.ts";

export type IntervalTask = ScheduledTask;

export interface AnimationLoopTask {
  cancel: () => void;
}
