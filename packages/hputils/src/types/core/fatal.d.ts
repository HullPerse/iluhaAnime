export type FatalKind = "render" | "chunk" | "startup" | "global-loop";

export interface FatalContext {
  scope: string;
  route?: string;
  themeName?: string;
}

export interface FatalInfo {
  kind: FatalKind;
  message: string;
  stack?: string;
  scope: string;
  themeName: string;
  route: string;
  timestamp: number;
  retryCount: number;
}
