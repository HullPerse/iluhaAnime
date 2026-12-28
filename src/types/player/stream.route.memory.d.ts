export type StreamRoute = "direct" | "proxy";

export interface RouteEntry {
  route: StreamRoute;
  at: number;
}

export type RouteMemory = Record<string, RouteEntry>;
