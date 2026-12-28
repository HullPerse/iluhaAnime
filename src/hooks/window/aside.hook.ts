import { useSyncExternalStore } from "react";

import { WINDOW_ASIDE_QUERY } from "@/config/ui/window.config";

function subscribeAside(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }

  const media = window.matchMedia(WINDOW_ASIDE_QUERY);
  media.addEventListener("change", onChange);

  return () => media.removeEventListener("change", onChange);
}

function matchesAside() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;

  return window.matchMedia(WINDOW_ASIDE_QUERY).matches;
}

export function useWindowAsideDocked(): boolean {
  return useSyncExternalStore<boolean>(subscribeAside, matchesAside);
}
