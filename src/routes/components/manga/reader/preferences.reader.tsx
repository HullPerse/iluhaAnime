import { useCell } from "@hullperse/hp_utils/react";
import { ReaderToolsSettings } from "@/routes/components/manga/reader/tools.settings.reader";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import Slider from "@/components/ui/range.component";
import {
  directionIcons,
  displayIcons,
  mangaReaderSettings,
  readerDirections,
  readerDisplays,
  readerTurns,
  turnIcons,
} from "@/config/manga/reader.config";
import { DEFAULT_SETTINGS } from "@/config/settings/settings.defaults.config";
import { useI18n } from "@/hooks/i18n.hook";
import { resetSetting } from "@/lib/core/system/reset.utils";
import { ReaderFrameControl } from "@/routes/components/manga/reader/frame.control.reader";
import { ReaderPageRadius } from "@/routes/components/manga/reader/page.radius.reader";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { ReaderBgOpts } from "@/routes/components/manga/reader/background.settings.reader";
import { ReaderSettingsDialog } from "@/routes/components/manga/reader/settings.dialog.reader";

const sectionsValue: readonly ("page" | "background" | "reading" | "tools")[] = [
  "reading",
  "page",
  "background",
  "tools",
];
const handlePatchSettings: (mangaPreload: number) => void = (mangaPreload) =>
  patchSettings({ mangaPreload });
const handleChange: (mangaAutoMarkRead: boolean) => void = (mangaAutoMarkRead) =>
  patchSettings({ mangaAutoMarkRead });
const handleCheckboxChange: (mangaBottomBarAlways: boolean) => void = (mangaBottomBarAlways) =>
  patchSettings({ mangaBottomBarAlways });
const handleSliderChange: (mangaReaderZoom: number) => void = (mangaReaderZoom) =>
  patchSettings({ mangaReaderZoom });

export function ReaderPreferences({
  brightness,
  autoMark,
  autoRunning,
  onAutoToggle,
  onDisplayChange,
  onClose,
}: {
  brightness: number;
  autoMark: boolean;
  autoRunning: boolean;
  onAutoToggle: () => void;
  onDisplayChange: (display: (typeof readerDisplays)[number]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const display = useCell(settingsAtoms.mangaReaderDisplay);
  const direction = useCell(settingsAtoms.mangaReaderDirection);
  const turn = useCell(settingsAtoms.mangaReaderTurn);
  const preload = useCell(settingsAtoms.mangaPreload);
  const splitWide = useCell(settingsAtoms.mangaSplitWide);
  const zoom = useCell(settingsAtoms.mangaReaderZoom);
  const containerWidth = useCell(settingsAtoms.mangaReaderWidth);
  const gap = useCell(settingsAtoms.mangaReaderGap);
  const pageRadius = useCell(settingsAtoms.mangaReaderPageRadius);
  const animated = useCell(settingsAtoms.mangaReaderAnimated);
  const panelsAlways = useCell(settingsAtoms.mangaBottomBarAlways);
  const [section, setSection] = useState<"reading" | "tools" | "page" | "background">("reading");

  const handleReset = useCallback<() => void>(() => {
    const defaultDisplay = DEFAULT_SETTINGS.mangaReaderDisplay;

    if (display !== defaultDisplay) onDisplayChange(defaultDisplay);
    resetSetting(mangaReaderSettings);
  }, [display, onDisplayChange]);

  return (
    <ReaderSettingsDialog
      sections={sectionsValue}
      active={section}
      onSection={setSection}
      onReset={handleReset}
      onClose={onClose}
    >
      <renderParts.part1
        section={section}
        t={t}
        display={display}
        onDisplayChange={onDisplayChange}
        direction={direction}
        turn={turn}
        preload={preload}
        autoMark={autoMark}
        panelsAlways={panelsAlways}
        autoRunning={autoRunning}
        onAutoToggle={onAutoToggle}
      />
      <renderParts.part2
        section={section}
        pageRadius={pageRadius}
        t={t}
        zoom={zoom}
        containerWidth={containerWidth}
        gap={gap}
        brightness={brightness}
        animated={animated}
        splitWide={splitWide}
      />
    </ReaderSettingsDialog>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  section,
  t,
  display,
  onDisplayChange,
  direction,
  turn,
  preload,
  autoMark,
  panelsAlways,
  autoRunning,
  onAutoToggle,
}: {
  section: "background" | "page" | "reading" | "tools";
  t: ReturnType<typeof useI18n>["t"];
  display: "book" | "paged" | "strip";
  onDisplayChange: (display: "book" | "paged" | "strip") => void;
  direction: "ltr" | "rtl" | "vertical";
  turn: "buttons" | "edges";
  preload: number;
  autoMark: boolean;
  panelsAlways: boolean;
  autoRunning: boolean;
  onAutoToggle: () => void;
}) {
  return (
    <>
      {section === "reading" && (
        <div className="grid gap-3">
          <fieldset className="grid gap-1.5 @sm:grid-cols-3">
            <legend className="pb-1 font-bold">{t("manga.reader.display")}</legend>
            {readerDisplays.map((value) => {
              const Icon = displayIcons[value];

              return (
                <Button
                  key={value}
                  variant={display === value ? "outline" : "default"}
                  aria-pressed={display === value}
                  className="justify-start gap-1.5 whitespace-normal"
                  onClick={() => {
                    if (display !== value) onDisplayChange(value);
                    patchSettings({ mangaReaderDisplay: value });
                  }}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  {t(`manga.reader.display.${value}`)}
                </Button>
              );
            })}
          </fieldset>
          <fieldset className="grid gap-1.5 @sm:grid-cols-3">
            <legend className="pb-1 font-bold">{t("manga.reader.direction")}</legend>
            {readerDirections.map((value) => {
              const Icon = directionIcons[value];

              return (
                <Button
                  key={value}
                  variant={direction === value ? "outline" : "default"}
                  aria-pressed={direction === value}
                  disabled={display !== "paged"}
                  className="justify-start gap-1.5 whitespace-normal"
                  onClick={() => patchSettings({ mangaReaderDirection: value })}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  {t(`manga.reader.direction.${value}`)}
                </Button>
              );
            })}
          </fieldset>
          <fieldset className="grid gap-1.5 @sm:grid-cols-2">
            <legend className="pb-1 font-bold">{t("manga.reader.turn")}</legend>
            {readerTurns.map((value) => {
              const Icon = turnIcons[value];

              return (
                <Button
                  key={value}
                  variant={turn === value ? "outline" : "default"}
                  aria-pressed={turn === value}
                  disabled={display !== "paged"}
                  className="justify-start gap-1.5 whitespace-normal"
                  onClick={() => patchSettings({ mangaReaderTurn: value })}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  {t(`manga.reader.turn.${value}`)}
                </Button>
              );
            })}
          </fieldset>
          <Slider
            label={t("manga.reader.preload")}
            min={0}
            max={6}
            step={1}
            value={preload}
            onChange={handlePatchSettings}
          />
          <label className="flex items-center gap-2">
            <Checkbox checked={autoMark} onChange={handleChange} />
            {t("manga.reader.autoMark")}
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={panelsAlways} onChange={handleCheckboxChange} />
            {t("manga.reader.bottomBarAlways")}
          </label>
        </div>
      )}
      {section === "tools" && (
        <ReaderToolsSettings autoRunning={autoRunning} onAutoToggle={onAutoToggle} />
      )}
    </>
  );
}

function renderPart2({
  section,
  pageRadius,
  t,
  zoom,
  containerWidth,
  gap,
  brightness,
  animated,
  splitWide,
}: {
  section: "background" | "page" | "reading" | "tools";
  pageRadius: number;
  t: ReturnType<typeof useI18n>["t"];
  zoom: number;
  containerWidth: number;
  gap: number;
  brightness: number;
  animated: boolean;
  splitWide: boolean;
}) {
  return (
    <>
      {section === "page" && (
        <div className="grid gap-3">
          <ReaderFrameControl />
          <ReaderPageRadius
            value={pageRadius}
            onChange={(mangaReaderPageRadius) => patchSettings({ mangaReaderPageRadius })}
          />
          <Slider
            label={t("manga.reader.zoom")}
            min={50}
            max={200}
            step={5}
            suffix="%"
            value={zoom}
            onChange={handleSliderChange}
          />
          <Slider
            label={t("manga.reader.containerWidth")}
            min={40}
            max={100}
            step={5}
            suffix="%"
            value={containerWidth}
            onChange={(mangaReaderWidth) => patchSettings({ mangaReaderWidth })}
          />
          <Slider
            label={t("manga.reader.gap")}
            min={0}
            max={64}
            step={4}
            suffix="px"
            value={gap}
            onChange={(mangaReaderGap) => patchSettings({ mangaReaderGap })}
          />
          <Slider
            label={t("manga.reader.brightness")}
            min={20}
            max={150}
            step={1}
            suffix="%"
            value={brightness}
            onChange={(mangaBrightness) => patchSettings({ mangaBrightness })}
          />
          <label className="flex items-center gap-2">
            <Checkbox
              checked={animated}
              onChange={(mangaReaderAnimated) => patchSettings({ mangaReaderAnimated })}
            />
            {t("manga.reader.animation")}
          </label>
          <label className="flex items-center gap-2">
            <Checkbox
              checked={splitWide}
              onChange={(mangaSplitWide) => patchSettings({ mangaSplitWide })}
            />
            {t("manga.reader.splitWide")}
          </label>
        </div>
      )}
      {section === "background" && <ReaderBgOpts />}
    </>
  );
}
