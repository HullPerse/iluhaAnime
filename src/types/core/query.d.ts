export type QueryPresetName = "static" | "slow" | "live" | "realtime";

export interface QueryPreset {
  staleTime: number;
  gcTime: number;
  retry: number | false;
  refetchOnWindowFocus: false;
}
