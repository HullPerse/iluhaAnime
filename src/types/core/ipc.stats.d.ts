export interface IpcStatEntry {
  invokes: number;
  bodyBytes: number;
  responseBytes: number;
  totalMs: number;
  errors: number;
  dedupHits: number;
  cacheHits: number;
  durationsMs: number[];
}
