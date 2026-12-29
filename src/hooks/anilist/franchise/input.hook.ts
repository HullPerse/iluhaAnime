import { useCallback, useEffect, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";

import {
  cameraCenteredOn,
  cameraTransform,
  clampScale,
  panCameraBy,
  screenToWorld,
  zoomCameraAt,
} from "@/lib/anilist/franchise.camera.utils";
import type { CameraPoint } from "@/types/anilist/anilist";
import type { FranchiseInputOptions } from "@/types/anilist/franchise/input";

export function useFranchiseInput({
  wrapperRef,
  cameraRef,
  minScale,
  maxScale,
  animateTo,
  wheelStep,
  scheduleCamera,
  panStartRef,
  wheelCleanupRef,
}: FranchiseInputOptions) {
  const zoomToElement = useCallback<
    (elementId: string, targetScale: number, animationDurationMs?: number) => void
  >(
    (elementId: string, targetScale: number, animationDurationMs = 300) => {
      const wrapper = wrapperRef.current;
      const element = document.querySelector(`#${elementId}`);

      if (!wrapper || !element) return;
      const wrapperRect = wrapper.getBoundingClientRect();
      const elementRect = element.getBoundingClientRect();
      const center: CameraPoint = {
        x: elementRect.left - wrapperRect.left + elementRect.width / 2,
        y: elementRect.top - wrapperRect.top + elementRect.height / 2,
      };
      const world = screenToWorld(center, cameraTransform(cameraRef.current));
      const target = cameraCenteredOn(
        world,
        { height: wrapperRect.height, width: wrapperRect.width },
        clampScale(targetScale, minScale, maxScale),
      );
      animateTo(target, animationDurationMs);
    },
    [animateTo, maxScale, minScale, wrapperRef, cameraRef],
  );

  const handleWheel = useCallback<(event: WheelEvent) => void>(
    (event: WheelEvent) => {
      const wrapper = wrapperRef.current;

      if (!wrapper) return;

      if (!event.ctrlKey) return;
      event.preventDefault();
      const rect = wrapper.getBoundingClientRect();
      const pointer: CameraPoint = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const factor = event.deltaY < 0 ? 1 + wheelStep : 1 / (1 + wheelStep);
      scheduleCamera(zoomCameraAt(cameraRef.current, pointer, factor, minScale, maxScale));
    },
    [scheduleCamera, maxScale, minScale, wheelStep, wrapperRef, cameraRef],
  );

  const handleMouseDown = useCallback<(event: ReactMouseEvent) => void>(
    (event: ReactMouseEvent) => {
      if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
      event.preventDefault();
      panStartRef.current = {
        clientX: event.clientX,
        clientY: event.clientY,
        camera: cameraRef.current,
      };
    },
    [panStartRef, cameraRef],
  );

  const [isPanning, setIsPanning] = useState<boolean>(false);

  useEffect(() => {
    if (!isPanning) return;
    const handleMouseMove = (event: MouseEvent) => {
      const start = panStartRef.current;

      if (!start) return;
      scheduleCamera(
        panCameraBy(start.camera, event.clientX - start.clientX, event.clientY - start.clientY),
      );
    };

    const handleMouseUp = () => {
      panStartRef.current = null;
      setIsPanning(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [scheduleCamera, isPanning, panStartRef]);

  const wrapperProps = {
    onMouseDown: (event: ReactMouseEvent) => {
      handleMouseDown(event);
      setIsPanning(true);
    },
    ref: (node: HTMLDivElement | null) => {
      wheelCleanupRef.current?.();
      wheelCleanupRef.current = null;
      wrapperRef.current = node;

      if (node) {
        node.addEventListener("wheel", handleWheel, { passive: false });
        wheelCleanupRef.current = () => node.removeEventListener("wheel", handleWheel);
      }
    },
  };

  return { zoomToElement, wrapperProps };
}
