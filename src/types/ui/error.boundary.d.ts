import type { FatalInfo } from "@/types/core/fatal";
import type { ErrorBoundaryState } from "@/types/core/ui";

export interface FatalBoundaryState extends ErrorBoundaryState {
  info: FatalInfo | null;
  live: FatalInfo | null;
  retries: number;
}
