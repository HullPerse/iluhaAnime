import type { Dispatch, RefObject, SetStateAction } from "react";

import type { DitherCanvasProps, DitherStatus } from "@/types/graphics/dither";

export function createDitherReporter({
  onErrorRef,
  onReadyRef,
  setStatus,
}: {
  onErrorRef: RefObject<DitherCanvasProps["onError"]>;
  onReadyRef: RefObject<DitherCanvasProps["onReady"]>;
  setStatus: Dispatch<SetStateAction<DitherStatus>>;
}) {
  const reportError = (message: string) => {
    const notify = onErrorRef.current;

    if (notify) notify(message);
    setStatus("error");
  };

  const markReady = () => {
    setStatus("ready");
    onReadyRef.current?.();
  };

  return { reportError, markReady };
}
