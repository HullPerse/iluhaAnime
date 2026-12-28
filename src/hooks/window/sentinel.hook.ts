import { useEffect, useEffectEvent, useRef } from "react";

const SCROLL_ROOT_SELECTOR = "[data-window-scroll], [data-scroll-root], [data-playlist-scroll]";

export function useScrollSentinel<T extends Element>(
  onIntersect: () => void,
  {
    enabled = true,
    rootMargin,
    rootSelector = SCROLL_ROOT_SELECTOR,
  }: {
    enabled?: boolean;
    rootMargin?: string;
    rootSelector?: string;
  },
) {
  const sentinel = useRef<T>(null);
  const notify = useEffectEvent<() => void>(() => {
    onIntersect();
  });

  useEffect(() => {
    const node = sentinel.current;

    if (!node || !enabled || typeof IntersectionObserver === "undefined") return;

    const root = node.closest(rootSelector);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) notify();
      },
      { root: root instanceof Element ? root : null, rootMargin },
    );
    observer.observe(node);

    return () => observer.disconnect();
  }, [enabled, rootMargin, rootSelector]);

  return sentinel;
}
