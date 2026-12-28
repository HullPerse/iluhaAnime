import type { RegisteredCommandName } from "@/types/core/ipc.generated";
import type { IpcStatEntry } from "@/types/core/ipc.stats";

export interface ApiTransport {
  call: <T>(command: RegisteredCommandName, args?: Record<string, unknown>) => Promise<Awaited<T>>;
}

export interface TransportStats extends IpcStatEntry {
  command: string;
}
