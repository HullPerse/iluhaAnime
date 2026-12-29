import type { RefObject } from "react";

import { PageIndicator } from "@/routes/components/manga/reader/page.indicator.reader";

function NovelPageOverlay({
  percent,
  bottomShown,
  pagePicker,
  pageButton,
  openPagePicker,
  handlePointerEnter,
  handlePointerLeave,
  handleJumpPosition,
}: {
  percent: number;
  bottomShown: boolean;
  pagePicker: boolean;
  pageButton: RefObject<HTMLButtonElement | null>;
  openPagePicker: (open: boolean) => void;
  handlePointerEnter: () => void;
  handlePointerLeave: () => void;
  handleJumpPosition: (index: number) => void;
}) {
  return (
    <div
      data-no-wheel
      className="pointer-events-none absolute inset-x-0 bottom-2 z-(--z-panel) flex justify-center"
    >
      <div
        inert={!bottomShown}
        aria-hidden={!bottomShown}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        className={bottomShown ? "opacity-100" : "opacity-0"}
      >
        <PageIndicator
          percentMode
          page={Math.round(percent / 5)}
          count={21}
          counter={`${percent}%`}
          open={pagePicker}
          onOpenChange={openPagePicker}
          trigger={pageButton}
          onJump={handleJumpPosition}
        />
      </div>
    </div>
  );
}

export default NovelPageOverlay;
