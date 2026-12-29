import type { RefObject } from "react";

import type { FranchiseCamera } from "@/types/anilist/anilist";

export interface FranchisePanStart {
  clientX: number;
  clientY: number;
  camera: FranchiseCamera;
}

export interface FranchiseInputOptions {
  wrapperRef: RefObject<HTMLDivElement | null>;
  cameraRef: RefObject<FranchiseCamera>;
  minScale: number;
  maxScale: number;
  animateTo: (target: FranchiseCamera, durationMs: number) => void;
  wheelStep: number;
  scheduleCamera: (next: FranchiseCamera) => void;
  panStartRef: RefObject<FranchisePanStart | null>;
  wheelCleanupRef: RefObject<(() => void) | null>;
}
