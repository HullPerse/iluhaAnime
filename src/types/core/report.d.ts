import type { FatalInfo } from "@/types/core/fatal";

export type FatalListener = (info: FatalInfo | null) => void;
