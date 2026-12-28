import { useCell } from "@hullperse/hp_utils/react";
import { useContext } from "react";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { ColorPickerTrigger } from "@/components/ui/color/trigger.color";
import Slider from "@/components/ui/range.component";
import Select from "@/components/ui/select.component";
import { SelectPortalBoxCtx } from "@/components/ui/select.portal.context";
import { useI18n } from "@/hooks/i18n.hook";
import {
  backgrounds,
  fonts,
  novelFonts,
  novelPage,
  themes,
} from "@/config/manga/novel.appearance.config";
import { novelPageStyle } from "@/lib/manga/novel.appearance.utils";
import { ReaderFrameSelect } from "@/routes/components/manga/reader/frame.select.reader";
import { ReaderPageRadius } from "@/routes/components/manga/reader/page.radius.reader";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { NovelPreferences } from "@/types/manga/novel";

export function NovelAppearance({ section }: { section: "text" | "page" | "background" }) {
  const { t } = useI18n();
  const preferences = useCell(settingsAtoms.novelReader);
  const portal = useContext<HTMLElement | null>(SelectPortalBoxCtx);

  function set<K extends keyof NovelPreferences>(key: K, value: NovelPreferences[K]) {
    patchSettings({ novelReader: { ...settingsAtoms.novelReader.get(), [key]: value } });
  }

  const handleSet = (
    value: "custom" | "page" | "black" | "white" | "charcoal" | "sepia" | "paper" | "app",
  ): void => set("background", value);
  const handleChange = (value: string): void => set("backgroundCustom", value);

  if (section === "background") {
    return (
      <div className="grid gap-1">
        <span>{t("manga.novel.surround")}</span>
        <Select
          label={t("manga.novel.surround")}
          value={preferences.background}
          options={backgrounds.map((value) => ({
            value,
            label:
              value === "paper" || value === "app" || value === "page"
                ? t(`manga.novel.${value}`)
                : t(`manga.reader.background.${value}`),
          }))}
          onChange={handleSet}
        />
        {preferences.background === "custom" && (
          <ColorPickerTrigger
            container={portal}
            label={t("manga.reader.background.custom")}
            value={preferences.backgroundCustom ?? "#202020"}
            onChange={handleChange}
          />
        )}
      </div>
    );
  }

  if (section === "page") {
    return (
      <div className="grid gap-4">
        <fieldset className="grid grid-cols-2 gap-2 @sm:grid-cols-4">
          <legend className="mb-2 text-sm font-semibold">{t("manga.novel.pageTheme")}</legend>
          {themes.map((theme) => (
            <Button
              key={theme}
              variant={preferences.theme === theme ? "outline" : "default"}
              aria-pressed={preferences.theme === theme}
              className="grid min-w-0 justify-items-center gap-1 p-2 text-xs whitespace-normal"
              onClick={() => set("theme", theme)}
            >
              <span
                aria-hidden
                className="grid h-9 w-full place-items-center text-base"
                style={novelPage[theme]}
              >
                Aa
              </span>
              {t(`manga.novel.${theme}`)}
            </Button>
          ))}
        </fieldset>
        <ReaderFrameSelect
          value={preferences.frame ?? "none"}
          onChange={(value) => set("frame", value)}
        />
        <ReaderPageRadius
          value={preferences.pageRadius ?? 0}
          onChange={(value) => set("pageRadius", value)}
        />
        <Slider
          label={t("manga.novel.width")}
          min={40}
          max={90}
          step={2}
          value={preferences.width}
          onChange={(value) => set("width", value)}
        />
        <Slider
          label={t("manga.novel.pageGap")}
          min={0}
          max={64}
          step={4}
          suffix="px"
          value={preferences.pageGap ?? 16}
          onChange={(value) => set("pageGap", value)}
        />
        <Slider
          label={t("manga.novel.imageBrightness")}
          min={20}
          max={150}
          step={1}
          suffix="%"
          value={preferences.imageBrightness ?? 100}
          onChange={(value) => set("imageBrightness", value)}
        />
        <label className="flex items-center justify-between gap-3">
          {t("manga.novel.showTitle")}
          <Checkbox
            checked={preferences.showTitle ?? true}
            onChange={(value) => set("showTitle", value)}
          />
        </label>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <renderParts.part1 t={t} preferences={preferences} set={set} />
      <renderParts.part2 t={t} preferences={preferences} set={set} />
    </div>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  preferences,
  set,
}: {
  t: ReturnType<typeof useI18n>["t"];
  preferences: {
    theme: "dark" | "graphite" | "light" | "sepia";
    background: "app" | "black" | "charcoal" | "custom" | "page" | "paper" | "sepia" | "white";
    backgroundCustom?: string | undefined;
    frame?: "dark" | "gold" | "inset" | "light" | "none" | "shadow" | "win95" | undefined;
    alignment?: "justify" | "left" | undefined;
    paragraphGap?: number | undefined;
    pageRadius?: number | undefined;
    pageGap?: number | undefined;
    imageBrightness?: number | undefined;
    font: "arial" | "sans" | "serif" | "times" | "verdana";
    weight?: 400 | 500 | 700 | undefined;
    letterSpacing?: number | undefined;
    indent?: boolean | undefined;
    hyphenate?: boolean | undefined;
    showTitle?: boolean | undefined;
    size: number;
    lineHeight: number;
    width: number;
  };
  set: <K extends keyof NovelPreferences>(
    key: K,
    value: {
      theme: "dark" | "graphite" | "light" | "sepia";
      background: "app" | "black" | "charcoal" | "custom" | "page" | "paper" | "sepia" | "white";
      backgroundCustom?: string | undefined;
      frame?: "dark" | "gold" | "inset" | "light" | "none" | "shadow" | "win95" | undefined;
      alignment?: "justify" | "left" | undefined;
      paragraphGap?: number | undefined;
      pageRadius?: number | undefined;
      pageGap?: number | undefined;
      imageBrightness?: number | undefined;
      font: "arial" | "sans" | "serif" | "times" | "verdana";
      weight?: 400 | 500 | 700 | undefined;
      letterSpacing?: number | undefined;
      indent?: boolean | undefined;
      hyphenate?: boolean | undefined;
      showTitle?: boolean | undefined;
      size: number;
      lineHeight: number;
      width: number;
    }[K],
  ) => void;
}) {
  return (
    <>
      <section
        lang="ru"
        aria-label={t("manga.novel.textPreview")}
        style={{ ...novelPageStyle(preferences), borderRadius: 0, maxWidth: "100%" }}
        className="windows95-border space-y-(--novel-paragraph-gap) overflow-hidden px-4 py-3 wrap-anywhere [&_p]:indent-(--novel-indent)"
      >
        <p>{t("manga.novel.preview.first")}</p>
        <p>{t("manga.novel.preview.second")}</p>
      </section>
      <fieldset className="grid grid-cols-2 gap-2 @lg:grid-cols-5">
        <legend className="mb-2 text-sm font-semibold">{t("manga.novel.font")}</legend>
        {fonts.map((font) => (
          <Button
            key={font}
            variant={preferences.font === font ? "outline" : "default"}
            aria-pressed={preferences.font === font}
            className="grid min-w-0 justify-items-center gap-1 px-1.5 py-2 text-xs whitespace-normal"
            onClick={() => set("font", font)}
          >
            <span
              aria-hidden
              style={{ fontFamily: novelFonts[font] }}
              className="text-xl leading-none"
            >
              Aa
            </span>
            {t(`manga.novel.${font}`)}
          </Button>
        ))}
      </fieldset>
      <div className="grid min-w-0 items-center gap-4 @sm:grid-cols-2">
        <Slider
          label={t("manga.novel.size")}
          min={14}
          max={36}
          step={1}
          value={preferences.size}
          onChange={(value) => set("size", value)}
        />
        <fieldset className="grid grid-cols-3 gap-1">
          <legend className="mb-1 text-xs">{t("manga.novel.weight")}</legend>
          {([400, 500, 700] satisfies readonly (400 | 500 | 700)[]).map((weight) => (
            <Button
              key={weight}
              variant={(preferences.weight ?? 400) === weight ? "outline" : "default"}
              aria-pressed={(preferences.weight ?? 400) === weight}
              className="px-1 text-xs whitespace-normal"
              style={{ fontWeight: weight }}
              onClick={() => set("weight", weight)}
            >
              {t(`manga.novel.weight.${weight}`)}
            </Button>
          ))}
        </fieldset>
      </div>
      <fieldset className="border-muted grid gap-3 border-y py-3">
        <legend className="text-sm font-semibold">{t("manga.novel.spacing")}</legend>
        <Slider
          label={t("manga.novel.lineHeight")}
          min={1.3}
          max={2.2}
          step={0.05}
          value={preferences.lineHeight}
          onChange={(value) => set("lineHeight", value)}
        />
        <Slider
          label={t("manga.novel.paragraphGap")}
          min={0}
          max={32}
          step={1}
          suffix="px"
          value={preferences.paragraphGap ?? Math.round(preferences.size * 0.8)}
          onChange={(value) => set("paragraphGap", value)}
        />
        <Slider
          label={t("manga.novel.letterSpacing")}
          min={-0.5}
          max={2}
          step={0.1}
          suffix="px"
          value={preferences.letterSpacing ?? 0}
          onChange={(value) => set("letterSpacing", value)}
        />
      </fieldset>
    </>
  );
}

function renderPart2({
  t,
  preferences,
  set,
}: {
  t: ReturnType<typeof useI18n>["t"];
  preferences: {
    theme: "dark" | "graphite" | "light" | "sepia";
    background: "app" | "black" | "charcoal" | "custom" | "page" | "paper" | "sepia" | "white";
    backgroundCustom?: string | undefined;
    frame?: "dark" | "gold" | "inset" | "light" | "none" | "shadow" | "win95" | undefined;
    alignment?: "justify" | "left" | undefined;
    paragraphGap?: number | undefined;
    pageRadius?: number | undefined;
    pageGap?: number | undefined;
    imageBrightness?: number | undefined;
    font: "arial" | "sans" | "serif" | "times" | "verdana";
    weight?: 400 | 500 | 700 | undefined;
    letterSpacing?: number | undefined;
    indent?: boolean | undefined;
    hyphenate?: boolean | undefined;
    showTitle?: boolean | undefined;
    size: number;
    lineHeight: number;
    width: number;
  };
  set: <K extends keyof NovelPreferences>(
    key: K,
    value: {
      theme: "dark" | "graphite" | "light" | "sepia";
      background: "app" | "black" | "charcoal" | "custom" | "page" | "paper" | "sepia" | "white";
      backgroundCustom?: string | undefined;
      frame?: "dark" | "gold" | "inset" | "light" | "none" | "shadow" | "win95" | undefined;
      alignment?: "justify" | "left" | undefined;
      paragraphGap?: number | undefined;
      pageRadius?: number | undefined;
      pageGap?: number | undefined;
      imageBrightness?: number | undefined;
      font: "arial" | "sans" | "serif" | "times" | "verdana";
      weight?: 400 | 500 | 700 | undefined;
      letterSpacing?: number | undefined;
      indent?: boolean | undefined;
      hyphenate?: boolean | undefined;
      showTitle?: boolean | undefined;
      size: number;
      lineHeight: number;
      width: number;
    }[K],
  ) => void;
}) {
  return (
    <>
      <fieldset className="grid grid-cols-2 gap-1">
        <legend className="mb-1 text-xs">{t("manga.novel.alignment")}</legend>
        {(["left", "justify"] satisfies readonly ("left" | "justify")[]).map((alignment) => (
          <Button
            key={alignment}
            variant={(preferences.alignment ?? "left") === alignment ? "outline" : "default"}
            aria-pressed={(preferences.alignment ?? "left") === alignment}
            className="px-1 text-xs whitespace-normal"
            onClick={() => set("alignment", alignment)}
          >
            {t(`manga.novel.alignment.${alignment}`)}
          </Button>
        ))}
      </fieldset>
      <div className="border-muted grid gap-2 border-t pt-3">
        <label className="flex items-center justify-between gap-3">
          {t("manga.novel.indent")}
          <Checkbox
            checked={preferences.indent ?? false}
            onChange={(value) => set("indent", value)}
          />
        </label>
        <label className="flex items-center justify-between gap-3">
          {t("manga.novel.hyphenate")}
          <Checkbox
            checked={preferences.hyphenate ?? false}
            onChange={(value) => set("hyphenate", value)}
          />
        </label>
      </div>
    </>
  );
}
