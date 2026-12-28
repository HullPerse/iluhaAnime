import { useCallback, useEffect, useRef, useState } from "react";

const BOTTOM_BAR_HIDE_MS = 3000;
export const BOTTOM_BAR_REVEAL = 120;
export const TOP_BAR_REVEAL = 120;

export function useReaderBar({ always, pinned }: { always: boolean; pinned: boolean }) {
  const [visible, setVisible] = useState<boolean>(true);
  const shown = useRef<boolean>(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const update = useCallback<(value: boolean) => void>((value: boolean) => {
    if (shown.current === value) return;
    shown.current = value;
    setVisible(value);
  }, []);
  const clear = useCallback<() => void>(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const release = useCallback<() => void>(() => {
    clear();

    if (always || pinned) return;
    timer.current = setTimeout(() => update(false), BOTTOM_BAR_HIDE_MS);
  }, [always, pinned, clear, update]);
  const reveal = useCallback<() => void>(() => {
    update(true);
    release();
  }, [release, update]);
  const hold = useCallback<() => void>(() => {
    clear();
    update(true);
  }, [clear, update]);

  useEffect(() => {
    if (always || pinned) {
      clear();
      update(true);

      return clear;
    }

    reveal();

    return clear;
  }, [always, pinned, reveal, clear, update]);

  return { shown: visible, reveal, hold, release };
}
