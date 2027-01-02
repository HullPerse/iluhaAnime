import { useEffect } from "react";
import { saveWindowState } from "@tauri-apps/plugin-window-state";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { clearDitherCaches } from "@/lib/graphics/dither.utils";

export function useRootSettings({
  enableAnimations,
  scrollFade,
  retroStyle,
  uiDensity,
  customScrollbar,
}: {
  enableAnimations: boolean;
  scrollFade: boolean;
  retroStyle: "classic" | "high-contrast" | "soft";
  uiDensity: "comfortable" | "compact";
  customScrollbar: boolean;
}) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("no-animations", !enableAnimations);
    root.classList.toggle("scroll-fade-enabled", scrollFade);
    root.dataset.retroStyle = retroStyle;
    root.dataset.uiDensity = uiDensity;
  }, [enableAnimations, retroStyle, uiDensity, scrollFade]);

  useEffect(() => {
    document.documentElement.classList.toggle("native-scrollbar", !customScrollbar);
  }, [customScrollbar]);

  useEffect(() => {
    const save = () => {
      saveWindowState().catch((error) => reportBackgroundError("window-state.save", error));
    };

    const releaseCaches = () => {
      clearDitherCaches();
    };

    window.addEventListener("beforeunload", save);
    document.addEventListener("visibilitychange", save);
    window.addEventListener("pagehide", releaseCaches);

    return () => {
      window.removeEventListener("beforeunload", save);
      document.removeEventListener("visibilitychange", save);
      window.removeEventListener("pagehide", releaseCaches);
      releaseCaches();
    };
  }, []);
}
