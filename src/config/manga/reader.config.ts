import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronsLeftRight,
  FileText,
  MousePointerClick,
  Rows3,
} from "lucide-react";

import type { MangaServer } from "@/api/manga.api";

export const readerModes = ["rtl", "ltr", "vertical", "strip", "book"] as const;
export const readerDisplays = ["paged", "strip", "book"] as const;
export const readerDirections = ["rtl", "ltr", "vertical"] as const;
export const readerTurns = ["edges", "buttons"] as const;
export const readerBackgrounds = ["black", "charcoal", "white", "sepia"] as const;
export const activeMangaServer: MangaServer = "compressed";
export const displayIcons = { paged: FileText, strip: Rows3, book: BookOpen } as const;
export const directionIcons = { rtl: ArrowLeft, ltr: ArrowRight, vertical: ArrowDown } as const;
export const turnIcons = { edges: MousePointerClick, buttons: ChevronsLeftRight } as const;

const sharedReaderSettings = [
  "mangaAutoMarkRead",
  "mangaBottomBarAlways",
  "mangaReaderAnimated",
  "mangaLoupeSize",
  "mangaLoupeZoom",
  "mangaLoupeHideCursor",
  "mangaAutoSpeed",
  "mangaAutoPause",
  "mangaAutoNext",
  "mangaAutoHold",
  "mangaAutoCorner",
] as const;

export const mangaReaderSettings = [
  ...sharedReaderSettings,
  "mangaReaderDisplay",
  "mangaReaderDirection",
  "mangaReaderTurn",
  "mangaPreload",
  "mangaReaderFrame",
  "mangaReaderPageRadius",
  "mangaReaderZoom",
  "mangaReaderWidth",
  "mangaReaderGap",
  "mangaBrightness",
  "mangaSplitWide",
  "mangaReaderBackground",
  "mangaReaderBackgroundCustom",
  "mangaAutoInterval",
] as const;

export const novelReaderSettings = [...sharedReaderSettings, "novelReader"] as const;

export const readerPalette: Record<string, { backgroundColor: string; color: string }> = {
  black: { backgroundColor: "#000000", color: "#ffffff" },
  charcoal: { backgroundColor: "#262626", color: "#ffffff" },
  white: { backgroundColor: "#ffffff", color: "#181818" },
  sepia: { backgroundColor: "#ede0c8", color: "#30251d" },
};

export const readerPageFrames = {
  none: "",
  dark: "outline-2 outline-black",
  light: "outline-2 outline-white",
  shadow: "outline-1 outline-black/50 shadow-[0_6px_24px_#0009]",
  win95:
    "border-2 border-t-win-highlight border-l-win-highlight border-r-win-shadow border-b-win-shadow shadow-[0_0_0_1px_#000]",
  gold: "windows95-fav-border shadow-[0_0_0_1px_#000]",
  inset: "shadow-[inset_0_0_0_1px_#ffffff66,inset_0_0_28px_#000a]",
};
