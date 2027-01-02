import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

export function useOnScreen<T extends HTMLElement>(options?: {
  rootSelector?: string;
  rootMargin?: string;
}): readonly [RefObject<T | null>, boolean] {
  const rootSelector = options?.rootSelector ?? "[data-playlist-scroll]";
  const rootMargin = options?.rootMargin ?? "256px";
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState<boolean>(false);

  useEffect(() => {
    const element = ref.current;

    if (!element || typeof IntersectionObserver === "undefined") {
      setVisible(true);

      return;
    }

    const root = element.closest(rootSelector);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { root: root instanceof Element ? root : null, rootMargin },
    );
    observer.observe(element);

    return () => observer.disconnect();
  }, [rootMargin, rootSelector]);

  return [ref, visible];
}
