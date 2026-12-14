import { useCell } from "@hullperse/hp_utils/react";
import { useContext, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { ColorPickerTrigger } from "@/components/ui/color/trigger.color";
import Slider from "@/components/ui/range.component";
import Select, { SelectPortalContainerContext } from "@/components/ui/select.component";
import { novelReaderSettings } from "@/config/manga/reader.config";
import { useI18n } from "@/hooks/i18n.hook";
import { resetSetting } from "@/lib/core/system/reset.utils";
import { readerColors } from "@/lib/manga/reader.utils";
import { ReaderToolsSettings } from "@/routes/components/manga/reader/toolsSettings.reader";
import { ReaderSettingsDialog } from "@/routes/components/manga/reader/settingsDialog.reader";
import {
  ReaderFrameSelect,
  ReaderPageRadius,
} from "@/routes/components/manga/reader/appearance.reader";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { SettingsDefaults } from "@/types/ui/settings";

type Preferences = SettingsDefaults["novelReader"];

const themes = ["light", "dark", "graphite", "sepia"] as const;
const backgrounds = [
  "black",
  "charcoal",
  "white",
  "sepia",
  "custom",
  "paper",
  "app",
  "page",
] as const;
const fonts = ["serif", "sans", "verdana", "arial", "times"] as const;
const sections = ["text", "page", "reading", "tools"] as const;

export function novelSurround({ background, backgroundCustom, theme }: Preferences) {
  if (background === "page") {
    const { backgroundColor, color } = novelPage[theme];

    return { backgroundColor, color };
  }

  if (background === "paper") return readerColors("custom", "#ece9e1");

  if (background === "app")
    return { backgroundColor: "var(--color-primary)", color: "var(--color-text)" };

  return readerColors(background, backgroundCustom ?? "#202020");
}

const novelPage = {
  light: { color: "#000", backgroundColor: "#fff", colorScheme: "light" },
  dark: { color: "#fff", backgroundColor: "#000", colorScheme: "dark" },
  graphite: { color: "#ddd", backgroundColor: "#141414", colorScheme: "dark" },
  sepia: { color: "#372a19", backgroundColor: "#f6ead1", colorScheme: "light" },
};

const novelFonts = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: '"Segoe UI", Arial, sans-serif',
  verdana: 'Verdana, "Segoe UI", sans-serif',
  arial: "Arial, sans-serif",
  times: '"Times New Roman", Georgia, serif',
};

export function novelPageStyle(preferences: Preferences): CSSProperties & {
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

export function NovelAppearance({ section }: { section: "text" | "page" | "background" }) {
  const { t } = useI18n();
  const preferences = useCell(settingsAtoms.novelReader);
  const portal = useContext(SelectPortalContainerContext);

  function set<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    patchSettings({ novelReader: { ...settingsAtoms.novelReader.get(), [key]: value } });
  }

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
          onChange={(value) => set("background", value)}
        />
        {preferences.background === "custom" && (
          <ColorPickerTrigger
            container={portal}
            label={t("manga.reader.background.custom")}
            value={preferences.backgroundCustom ?? "#202020"}
            onChange={(value) => set("backgroundCustom", value)}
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
          {([400, 500, 700] as const).map((weight) => (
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
      <fieldset className="grid grid-cols-2 gap-1">
        <legend className="mb-1 text-xs">{t("manga.novel.alignment")}</legend>
        {(["left", "justify"] as const).map((alignment) => (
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
    </div>
  );
}

export default function NovelPreferences({
  actions,
  autoRunning,
  illustrated,
  onAutoToggle,
  onClose,
}: {
  actions: ReactNode;
  autoRunning: boolean;
  illustrated: boolean;
  onAutoToggle: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [section, setSection] = useState<(typeof sections)[number]>("text");
  const autoMark = useCell(settingsAtoms.mangaAutoMarkRead);
  const panelsAlways = useCell(settingsAtoms.mangaBottomBarAlways);
  const animated = useCell(settingsAtoms.mangaReaderAnimated);

  return (
    <ReaderSettingsDialog
      sections={sections}
      active={section}
      onSection={setSection}
      onReset={() => resetSetting(novelReaderSettings)}
      onClose={onClose}
    >
      {section === "text" && <NovelAppearance section="text" />}
      {section === "reading" && (
        <div className="grid gap-3">
          <label className="flex items-center justify-between gap-3">
            {t("manga.reader.autoMark")}
            <Checkbox
              checked={autoMark}
              onChange={(mangaAutoMarkRead) => patchSettings({ mangaAutoMarkRead })}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            {t("manga.reader.bottomBarAlways")}
            <Checkbox
              checked={panelsAlways}
              onChange={(mangaBottomBarAlways) => patchSettings({ mangaBottomBarAlways })}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            {t("manga.reader.animation")}
            <Checkbox
              checked={animated}
              onChange={(mangaReaderAnimated) => patchSettings({ mangaReaderAnimated })}
            />
          </label>
          <div className="ui-toolbar flex-wrap">{actions}</div>
        </div>
      )}
      {section === "tools" && (
        <ReaderToolsSettings
          text
          illustrated={illustrated}
          autoRunning={autoRunning}
          onAutoToggle={onAutoToggle}
        />
      )}
      {section === "page" && (
        <div className="grid gap-4">
          <NovelAppearance section="page" />
          <section className="border-muted border-y py-4">
            <NovelAppearance section="background" />
          </section>
        </div>
      )}
    </ReaderSettingsDialog>
  );
}
