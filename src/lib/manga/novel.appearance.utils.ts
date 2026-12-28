import type { CSSProperties } from "react";

import { novelFonts, novelPage } from "@/config/manga/novel.appearance.config";
import { readerColors } from "@/lib/manga/reader.utils";
import type { NovelPreferences } from "@/types/manga/novel";

export function novelSurround({ background, backgroundCustom, theme }: NovelPreferences) {
  if (background === "page") {
    const { backgroundColor, color } = novelPage[theme];

    return { backgroundColor, color };
  }

  if (background === "paper") return readerColors("custom", "#ece9e1");

  if (background === "app") {
    return { backgroundColor: "var(--color-primary)", color: "var(--color-text)" };
  }

  return readerColors(background, backgroundCustom ?? "#202020");
}

export function novelPageStyle(preferences: NovelPreferences): CSSProperties & {
  "--novel-paragraph-gap": string;
  "--novel-indent": string;
} {
  const { theme, font, width, size, lineHeight, pageRadius, alignment, paragraphGap } = preferences;

  return {
    ...novelPage[theme],
    maxWidth: `${width}ch`,
    fontFamily: novelFonts[font],
    fontSize: size,
    lineHeight,
    fontWeight: preferences.weight ?? 400,
    letterSpacing: preferences.letterSpacing ?? 0,
    hyphens: preferences.hyphenate ? "auto" : "manual",
    borderRadius: pageRadius ?? 0,
    textAlign: alignment ?? "left",
    "--novel-paragraph-gap": paragraphGap === undefined ? "0.8em" : `${paragraphGap}px`,
    "--novel-indent": preferences.indent ? "1.5em" : "0",
  };
}
