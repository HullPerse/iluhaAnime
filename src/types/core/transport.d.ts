import type { RegisteredCommandName } from "@/types/core/ipc.generated";

export interface ApiTransport {
  call: <T>(command: RegisteredCommandName, args?: Record<string, unknown>) => Promise<Awaited<T>>;
}

export interface TransportStats {
  command: string;
  invokes: number;
  bodyBytes: number;
  responseBytes: number;
  totalMs: number;
  errors: number;
  dedupHits: number;
  cacheHits: number;
  durationsMs: number[];
}
