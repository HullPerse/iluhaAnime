import type { AniMedia } from "@/types/anilist/anilist";

import type { RegisteredCommandName } from "@/types/core/ipc.generated";

export type CommandName = RegisteredCommandName;

export interface HostStats {
  cpuUsage: number;
  memoryUsed: number;
  memoryTotal: number;
  netRxBps: number;
  netTxBps: number;
}

export interface SpotlightPage {
  media: AniMedia[];
  total: number;
}

export interface FilterPage {
  media: AniMedia[];
  total: number;
}

export interface IpcErrorEnvelope {
  code: string;
  message: string;
}

export interface IpcCommandContract {
  name: string;
  args: string[];
  result: string;
}
