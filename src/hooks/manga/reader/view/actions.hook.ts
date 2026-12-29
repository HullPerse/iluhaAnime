import { useCallback } from "react";

import type { useReaderConfig } from "@/hooks/manga/reader/view/config.hook";
import type { useReaderControls } from "@/hooks/manga/reader/view/controls.hook";
import type { useReaderTracking } from "@/hooks/manga/reader/view/tracking.hook";

export function useReaderActions({
  base,
  tracking,
  controls,
  previous,
  next,
  onClose,
  onPosition,
  onVisitPage,
}: {
  base: ReturnType<typeof useReaderConfig>;
  tracking: ReturnType<typeof useReaderTracking>;
  controls: ReturnType<typeof useReaderControls>;
  previous: (() => void) | undefined;
  next: (() => void) | undefined;
  onClose: () => void;
  onPosition: ((page: number) => void) | undefined;
  onVisitPage: ((page: number) => void) | undefined;
}) {
  const { offset, setPage, scrollTimer, settings, setSettings, page, topBar, bottomBar } = base;
  const { latest, leave, closePreferences, jumpTo } = tracking;
  const { auto } = controls;
  const handlePage = useCallback<(next: number, position: number) => void>(
    (next, position) => {
      offset.current = position;
      setPage(next);

      if (scrollTimer.current) clearTimeout(scrollTimer.current);
      scrollTimer.current = setTimeout(() => latest.current.save(next, position), 1000);
    },
    [offset, setPage, scrollTimer, latest],
  );
  const handleOffset = useCallback<(position: number) => void>(
    (position) => {
      offset.current = position;
    },
    [offset],
  );
  const handleHold = useCallback<() => void>(() => topBar.hold(), [topBar]);
  const handleRelease = useCallback<() => void>(() => topBar.release(), [topBar]);
  const handleLeave = (): void => leave(onClose);
  const handlePrevious = (): void | undefined => previous && leave(previous);
  const handleNext = (): void | undefined => next && leave(next, true);
  const handleToggleSettings = (): void => {
    if (settings) closePreferences();
    else setSettings(true);
  };
  const handleToggle = useCallback<() => void>(() => auto.toggle(), [auto]);
  const handleHoverStart = useCallback<() => void>(() => bottomBar.hold(), [bottomBar]);
  const handleHoverEnd = useCallback<() => void>(() => bottomBar.release(), [bottomBar]);
  const handleJump = (index: number): void => {
    onPosition?.(page);

    if (onVisitPage) onVisitPage(index);
    else jumpTo(index);
  };

  return {
    handlePage,
    handleOffset,
    handleHold,
    handleRelease,
    handleLeave,
    handlePrevious,
    handleNext,
    handleToggleSettings,
    handleToggle,
    handleHoverStart,
    handleHoverEnd,
    handleJump,
  };
}
