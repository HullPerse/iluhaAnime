import type { ReactNode } from "react";

import { useContentLayout } from "@/hooks/window/layout.hook";

export function WindowContent({ children }: { children: ReactNode }) {
  const { contentRef, style } = useContentLayout();

  return (
    <div className="overflow-hidden" style={style}>
      <div ref={contentRef}>{children}</div>
    </div>
  );
}
