export interface PageTask {
  page: number;
  run: () => Promise<void>;
}

export interface QueuedPageTask extends PageTask {
  seq: number;
}
