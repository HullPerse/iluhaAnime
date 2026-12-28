export interface ScheduledTask {
  cancel: () => void;
}

export interface SleepTask extends ScheduledTask {
  readonly done: Promise<void>;
}
