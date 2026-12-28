import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";

import { WINDOW_RESIZE_TRANSITION } from "@/config/ui/window.config";

export function useContentLayout() {
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState<number>();
  const [canAnimateResize, setCanAnimateResize] = useState<boolean>(false);

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const measureHeight = () => {
      const next = content.offsetHeight;
      setContentHeight((current) => (current === next ? current : next));
    };

    measureHeight();

    const observer = new ResizeObserver(measureHeight);
    observer.observe(content);

    const frame = requestAnimationFrame(() => setCanAnimateResize(true));

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  const style = useMemo<CSSProperties>(
    () => ({
      height: contentHeight,
      transition: canAnimateResize ? WINDOW_RESIZE_TRANSITION : undefined,
    }),
    [canAnimateResize, contentHeight],
  );

  return { contentRef, style };
}
