export interface PageTask {
  page: number;
  run: () => Promise<void>;
}
