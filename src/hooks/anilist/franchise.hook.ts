import { useCallback, useEffect, useRef, useState } from "react";

import { FRANCHISE_VIEWPORT } from "@/config/graphics/graph.config";
import { useFranchiseInput } from "@/hooks/anilist/franchise/input.hook";
import { createAnimationLoop } from "@hullperse/hp_utils/interval";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import type { FranchiseCamera } from "@/types/anilist/anilist";
import type { FranchisePanStart } from "@/types/anilist/franchise/input";
import type { FranchiseViewport, FranchiseViewOpts } from "@/types/anilist/ui";
import type { AnimationLoopTask } from "@/types/core/interval";
import type { ScheduledTask } from "@/types/core/shared";

const DEFAULT_OPTIONS = FRANCHISE_VIEWPORT;

const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

const initialCamera = (scale: number): FranchiseCamera => ({ scale, x: 0, y: 0 });

export function useFranchiseViewport(options: FranchiseViewOpts = {}): FranchiseViewport {
  const { initialScale, maxScale, minScale, wheelStep } = { ...DEFAULT_OPTIONS, ...options };
  const [camera, setCamera] = useState<FranchiseCamera>(() => initialCamera(initialScale));
  const cameraRef = useRef<FranchiseCamera>(camera);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const panStartRef = useRef<FranchisePanStart | null>(null);
  const animationRef = useRef<AnimationLoopTask | null>(null);
  const rafTaskRef = useRef<ScheduledTask | null>(null);
  const pendingCameraRef = useRef<FranchiseCamera | null>(null);
  const wheelCleanupRef = useRef<(() => void) | null>(null);

  const cancelAnimation = useCallback<() => void>(() => {
    animationRef.current?.cancel();
    animationRef.current = null;
  }, []);

  const applyCamera = useCallback<(next: FranchiseCamera) => void>(
    (next: FranchiseCamera) => {
      cancelAnimation();
      cameraRef.current = next;
      setCamera(next);
    },
    [cancelAnimation],
  );
  useEffect(() => cancelAnimation, [cancelAnimation]);

  const scheduleCamera = useCallback<(next: FranchiseCamera) => void>(
    (next: FranchiseCamera) => {
      pendingCameraRef.current = next;

      if (rafTaskRef.current !== null) return;
      rafTaskRef.current = scheduleTask("raf", 0, () => {
        rafTaskRef.current = null;
        const pending = pendingCameraRef.current;
        pendingCameraRef.current = null;

        if (pending) applyCamera(pending);
      });
    },
    [applyCamera],
  );

  useEffect(
    () => () => {
      rafTaskRef.current?.cancel();
      rafTaskRef.current = null;
      wheelCleanupRef.current?.();
    },
    [],
  );

  const animateTo = useCallback<(target: FranchiseCamera, durationMs: number) => void>(
    (target: FranchiseCamera, durationMs: number) => {
      cancelAnimation();
      const from = cameraRef.current;

      const condition =
        durationMs <= 0 ||
        (from.x === target.x && from.y === target.y && from.scale === target.scale);

      if (condition) {
        applyCamera(target);

        return;
      }

      const start = performance.now();
      let loop: AnimationLoopTask | null = null;
      loop = createAnimationLoop((now) => {
        const t = Math.min(1, (now - start) / durationMs);
        const eased = easeInOutCubic(t);
        const next: FranchiseCamera = {
          scale: from.scale + (target.scale - from.scale) * eased,
          x: from.x + (target.x - from.x) * eased,
          y: from.y + (target.y - from.y) * eased,
        };
        cameraRef.current = next;
        setCamera(next);

        if (t >= 1) {
          animationRef.current = null;
          loop?.cancel();
        }
      });
      animationRef.current = loop;
    },
    [applyCamera, cancelAnimation],
  );

  const getScale = useCallback<() => number>(() => cameraRef.current.scale, []);

  const { zoomToElement, wrapperProps } = useFranchiseInput({
    wrapperRef,
    cameraRef,
    minScale,
    maxScale,
    animateTo,
    wheelStep,
    scheduleCamera,
    panStartRef,
    wheelCleanupRef,
  });

  return {
    getScale,
    transformStyle: {
      transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
      transformOrigin: "0 0",
    },
    wrapperProps,
    zoomToElement,
  };
}
