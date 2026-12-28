import type { QueryPreset } from "@/types/core/query";
import type { QueryClientConfig } from "@tanstack/react-query";

import type { QueryPresetName } from "@/types/core/query";

export const QUERY_CONFIG: QueryClientConfig = {
  defaultOptions: {
    mutations: {
      networkMode: "offlineFirst",
    },
    queries: {
      gcTime: 10 * 60 * 1000,
      networkMode: "offlineFirst",
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
      retry: (failureCount: number) => failureCount < 2,
      staleTime: 5 * 60 * 1000,
    },
  },
};

export const QUERY_PRESETS: Record<QueryPresetName, QueryPreset> = {
  static: { staleTime: Infinity, gcTime: 60 * 60 * 1000, retry: 1, refetchOnWindowFocus: false },
  slow: {
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
  },
  live: { staleTime: 5000, gcTime: 10 * 60 * 1000, retry: false, refetchOnWindowFocus: false },
  realtime: {
    staleTime: Infinity,
    gcTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  },
};
