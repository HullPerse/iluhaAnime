import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { cn } from "cn";
import { useCallback, useState } from "react";
import AudioDevice from "@/routes/components/player/media/audio.device.player";
import { PLAYER_LANGUAGE_CODES } from "@/config/player/languages.config";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import {
  CRT_CURVATURE_LABELS,
  CRT_CURVATURES,
  PLAYER_CABINET_IDS,
  PLAYER_CABINETS,
  PLAYER_MODE_IDS,
  PLAYER_MODES,
} from "@/config/settings/modes.config";
import { PLAYER_PROFILE_IDS } from "@/config/settings/profiles.config";
import { PLAYER_FONT_OPTIONS } from "@/config/player/fonts.config";
import { useI18n } from "@/hooks/i18n.hook";
import { MAX_CHAPTER_OFFSET } from "@/lib/core/player/chapter.utils";
import { MAX_FADE_SECONDS } from "@/lib/player/fade.utils";
import { DEFAULT_PLAYER_CONFIG } from "@/store/player.store";
import type {
  CrtCurvature,
  EndOfFileMode,
  HwdecMode,
  PlayerCabinetId,
  PlayerModeId,
  PlayerProfileId,
  PlayerSettings,
  PlayerSettingsTab,
  SeekMode,
} from "@/types/player/video.player";

import PlayerSlider from "@/routes/components/player/media/slider.player";

import { Section } from "@/routes/components/player/media/settings/section.settings";
import { Row } from "@/routes/components/player/media/settings/row.settings";
import { ColorInput } from "@/routes/components/player/media/settings/color.input.settings";

const SETTINGS_TABS: readonly {
  id: PlayerSettingsTab;
  labelKey:
    | "player.media.settings.screen"
    | "player.media.settings.playback"
    | "player.media.settings.tab.sound"
    | "player.media.settings.image";
}[] = [
  { id: "screen", labelKey: "player.media.settings.screen" },
  { id: "playback", labelKey: "player.media.settings.playback" },
  { id: "sound", labelKey: "player.media.settings.tab.sound" },
  { id: "image", labelKey: "player.media.settings.image" },
];

function SettingsPanel({
  settings,
  hwdec,
  seekMode,
  eofMode,
  autoHide,
  profile,
  streaming,
  onPatchSettings,
  onHwdec,
  onSeekMode,
  onEofMode,
  onAutoHide,
  onProfile,
}: {
  settings: PlayerSettings;
  hwdec: HwdecMode;
  seekMode: SeekMode;
  eofMode: EndOfFileMode;
  autoHide: boolean;
  profile: PlayerProfileId;
  streaming: boolean;
  onPatchSettings: (patch: Partial<PlayerSettings>) => void;
  onHwdec: (mode: HwdecMode) => void;
  onSeekMode: (mode: SeekMode) => void;
  onEofMode: (mode: EndOfFileMode) => void;
  onAutoHide: (autoHide: boolean) => void;
  onProfile: (profile: PlayerProfileId) => void;
}) {
  const { t } = useI18n();
  const languageOptions = [
    { value: "", label: t("player.media.settings.language.auto") },
    ...PLAYER_LANGUAGE_CODES.map((value) => ({
      value,
      label: t(`player.media.settings.language.${value}`),
    })),
  ];
  const fontOptions = PLAYER_FONT_OPTIONS.map((font) => ({ value: font, label: font }));
  const hwdecOptions: readonly { value: HwdecMode; label: string }[] = [
    { value: "auto-safe", label: t("player.media.settings.hwdec.auto.safe") },
    { value: "d3d11va", label: t("player.media.settings.hwdec.d3d11va") },
    { value: "cuda", label: t("player.media.settings.hwdec.cuda") },
    { value: "no", label: t("player.media.settings.hwdec.no") },
  ];
  const seekOptions: readonly { value: SeekMode; label: string }[] = [
    { value: "keyframes", label: t("player.media.settings.seek.keyframes") },
    { value: "exact", label: t("player.media.settings.seek.exact") },
  ];
  const eofOptions: readonly { value: EndOfFileMode; label: string }[] = [
    { value: "none", label: t("player.media.eof.none") },
    { value: "pause", label: t("player.media.eof.pause") },
    { value: "next", label: t("player.media.eof.next") },
    { value: "repeat", label: t("player.media.eof.repeat") },
  ];
  const profileOptions = PLAYER_PROFILE_IDS.map((id) => ({
    value: id,
    label: t(`player.media.settings.profile.${id}`),
  }));
  const tonemapOptions: readonly { value: PlayerSettings["toneMap"]; label: string }[] = [
    { value: "auto", label: t("player.media.settings.tonemap.auto") },
    { value: "manual", label: t("player.media.settings.tonemap.manual") },
  ];
  const primOptions = (
    [
      "auto",
      "bt.709",
      "bt.2020",
      "dci-p3",
      "display-p3",
    ] satisfies readonly PlayerSettings["targetPrim"][]
  ).map((value) => ({ value, label: value }));
  const trcOptions = (
    [
      "auto",
      "bt.1886",
      "srgb",
      "linear",
      "gamma2.2",
      "pq",
      "hlg",
    ] satisfies readonly PlayerSettings["targetTrc"][]
  ).map((value) => ({ value, label: value }));
  const modeOptions = PLAYER_MODE_IDS.map((id) => ({
    value: id,
    label: t(PLAYER_MODES[id].labelKey),
  }));
  const cabinetOptions = PLAYER_CABINET_IDS.map((id) => ({
    value: id,
    label: t(PLAYER_CABINETS[id]),
  }));
  const curvatureOptions = CRT_CURVATURES.map((value) => ({
    value: String(value),
    label: t(CRT_CURVATURE_LABELS[value]),
  }));
  const modeDef = PLAYER_MODES[settings.playerMode];

  const handlePatchSettings = useCallback<(loupeMode: "off" | "native" | "shader") => void>(
    (loupeMode) => onPatchSettings({ loupeMode }),
    [onPatchSettings],
  );
  const handleChange = useCallback<(value: PlayerModeId) => void>(
    (value) => onPatchSettings({ playerMode: value }),
    [onPatchSettings],
  );
  const handleSelectChange = useCallback<(value: PlayerCabinetId) => void>(
    (value) => onPatchSettings({ cabinet: value }),
    [onPatchSettings],
  );
  const handleHwdec = useCallback<(value: HwdecMode) => void>((value) => onHwdec(value), [onHwdec]);
  const handleSeekMode = useCallback<(value: SeekMode) => void>(
    (value) => onSeekMode(value),
    [onSeekMode],
  );
  const handleEofMode = useCallback<(value: EndOfFileMode) => void>(
    (value) => onEofMode(value),
    [onEofMode],
  );
  const handleCheckboxChange = useCallback<(pauseNextEpisode: boolean) => void>(
    (pauseNextEpisode) => onPatchSettings({ pauseNextEpisode }),
    [onPatchSettings],
  );
  const handleformat = useCallback<(value: number) => string>(
    (value) =>
      value === 0
        ? t("player.media.settings.fade.off")
        : t("player.media.settings.fade.seconds", { value }),
    [t],
  );
  const handleProfile = useCallback<(value: PlayerProfileId) => void>(
    (value) => onProfile(value),
    [onProfile],
  );
  const handleT = useCallback<(value: number) => string>(
    (value) =>
      t("player.media.settings.chapter.offset.seconds", {
        value: value > 0 ? `+${value}` : String(value),
      }),
    [t],
  );
  const handleClick = useCallback<() => void>(
    () => onPatchSettings({ ...DEFAULT_PLAYER_CONFIG }),
    [onPatchSettings],
  );
  const [tab, setTab] = useState<PlayerSettingsTab>("screen");
  const handleTabKeyDown = useCallback<(event: ReactKeyboardEvent<HTMLDivElement>) => void>(
    (event) => {
      const current = SETTINGS_TABS.findIndex((item) => item.id === tab);
      const last = SETTINGS_TABS.length - 1;
      const targetIndex =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? last
            : event.key === "ArrowLeft"
              ? current === 0
                ? last
                : current - 1
              : event.key === "ArrowRight"
                ? current === last
                  ? 0
                  : current + 1
                : null;

      if (targetIndex === null) return;
      const target = SETTINGS_TABS[targetIndex];

      if (!target) return;
      event.preventDefault();
      setTab(target.id);
    },
    [setTab, tab],
  );

  return (
    <div className="flex w-full flex-col gap-2">
      <div
        role="tablist"
        aria-label={t("player.media.panel.settings")}
        tabIndex={0}
        className="border-muted focus-visible:outline-text flex flex-wrap items-end gap-1 border-b-2 focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
        onKeyDown={handleTabKeyDown}
      >
        {SETTINGS_TABS.map((item) => {
          const selected = tab === item.id;

          return (
            <Button
              key={item.id}
              role="tab"
              id={`player-settings-tab-${item.id}`}
              aria-selected={selected}
              aria-controls="player-settings-panel"
              tabIndex={-1}
              disabled={selected}
              className={cn(
                "h-6 px-2 text-xs",
                selected
                  ? "windows95-active-border bg-primary font-bold disabled:opacity-100 disabled:border-t-win-highlight disabled:border-l-win-highlight disabled:border-b-muted disabled:border-r-muted"
                  : "windows95-border bg-primary/70",
              )}
              onClick={(event) => {
                setTab(item.id);
                event.currentTarget.parentElement?.focus();
              }}
            >
              {t(item.labelKey)}
            </Button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id="player-settings-panel"
        aria-labelledby={`player-settings-tab-${tab}`}
        className="flex flex-col gap-2"
      >
        {tab === "screen" && (
          <renderParts.part1
            t={t}
            settings={settings}
            handlePatchSettings={handlePatchSettings}
            modeOptions={modeOptions}
            handleChange={handleChange}
            cabinetOptions={cabinetOptions}
            handleSelectChange={handleSelectChange}
            modeDef={modeDef}
            curvatureOptions={curvatureOptions}
            onPatchSettings={onPatchSettings}
          />
        )}
        {tab === "playback" && (
          <>
            <renderParts.part2
              t={t}
              hwdec={hwdec}
              hwdecOptions={hwdecOptions}
              handleHwdec={handleHwdec}
              seekMode={seekMode}
              seekOptions={seekOptions}
              handleSeekMode={handleSeekMode}
              eofMode={eofMode}
              eofOptions={eofOptions}
              handleEofMode={handleEofMode}
              settings={settings}
              handleCheckboxChange={handleCheckboxChange}
              streaming={streaming}
              onPatchSettings={onPatchSettings}
              handleformat={handleformat}
              autoHide={autoHide}
              onAutoHide={onAutoHide}
              profile={profile}
              profileOptions={profileOptions}
              handleProfile={handleProfile}
            />
            <renderParts.part3
              t={t}
              streaming={streaming}
              settings={settings}
              onPatchSettings={onPatchSettings}
              handleT={handleT}
            />
          </>
        )}
        {tab === "sound" && (
          <>
            <renderParts.audio
              t={t}
              streaming={streaming}
              settings={settings}
              onPatchSettings={onPatchSettings}
              languageOptions={languageOptions}
            />
            <renderParts.part4
              t={t}
              streaming={streaming}
              settings={settings}
              languageOptions={languageOptions}
              onPatchSettings={onPatchSettings}
              fontOptions={fontOptions}
            />
          </>
        )}
        {tab === "image" && (
          <renderParts.part5
            t={t}
            settings={settings}
            onPatchSettings={onPatchSettings}
            primOptions={primOptions}
            trcOptions={trcOptions}
            tonemapOptions={tonemapOptions}
          />
        )}
      </div>
      <div className="border-muted border-t-2 pt-2">
        <renderParts.part6 handleClick={handleClick} t={t} />
      </div>
    </div>
  );
}

export default SettingsPanel;

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  audio: renderAudio,
  part4: renderPart4,
  part5: renderPart5,
  part6: renderPart6,
};

function renderPart1({
  t,
  settings,
  handlePatchSettings,
  modeOptions,
  handleChange,
  cabinetOptions,
  handleSelectChange,
  modeDef,
  curvatureOptions,
  onPatchSettings,
}: {
  t: ReturnType<typeof useI18n>["t"];
  settings: import("@/types/player/video.player").PlayerSettings;
  handlePatchSettings: (loupeMode: "native" | "off" | "shader") => void;
  modeOptions: { value: import("@/types/player/video.player").PlayerModeId; label: string }[];
  handleChange: (value: import("@/types/player/video.player").PlayerModeId) => void;
  cabinetOptions: { value: import("@/types/player/video.player").PlayerCabinetId; label: string }[];
  handleSelectChange: (value: import("@/types/player/video.player").PlayerCabinetId) => void;
  modeDef: import("@/types/core/modes").PlayerModeDef;
  curvatureOptions: { value: string; label: string }[];
  onPatchSettings: (patch: Partial<import("@/types/player/video.player").PlayerSettings>) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Row label={t("player.media.settings.loupe")}>
        <Select<PlayerSettings["loupeMode"]>
          className="flex-1"
          label={t("player.media.settings.loupe")}
          value={settings.loupeMode}
          options={[
            { value: "off", label: t("player.media.settings.loupe.off") },
            { value: "native", label: t("player.media.settings.loupe.native") },
            { value: "shader", label: t("player.media.settings.loupe.shader") },
          ]}
          onChange={handlePatchSettings}
        />
      </Row>
      <Row label={t("player.media.settings.mode")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.mode")}
          value={settings.playerMode}
          options={modeOptions}
          onChange={handleChange}
        />
      </Row>
      <Row label={t("player.media.settings.cabinet")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.cabinet")}
          value={settings.cabinet}
          options={cabinetOptions}
          onChange={handleSelectChange}
        />
      </Row>
      {modeDef.curvatureEditable && (
        <Row label={t("player.media.settings.curvature")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.curvature")}
            value={String(settings.crtCurvature)}
            options={curvatureOptions}
            onChange={(value) => onPatchSettings({ crtCurvature: Number(value) as CrtCurvature })}
          />
        </Row>
      )}
    </div>
  );
}

function renderPart2({
  t,
  hwdec,
  hwdecOptions,
  handleHwdec,
  seekMode,
  seekOptions,
  handleSeekMode,
  eofMode,
  eofOptions,
  handleEofMode,
  settings,
  handleCheckboxChange,
  streaming,
  onPatchSettings,
  handleformat,
  autoHide,
  onAutoHide,
  profile,
  profileOptions,
  handleProfile,
}: {
  t: ReturnType<typeof useI18n>["t"];
  hwdec: import("@/types/player/video.player").HwdecMode;
  hwdecOptions: readonly {
    value: import("@/types/player/video.player").HwdecMode;
    label: string;
  }[];
  handleHwdec: (value: import("@/types/player/video.player").HwdecMode) => void;
  seekMode: import("@/types/player/video.player").SeekMode;
  seekOptions: readonly { value: import("@/types/player/video.player").SeekMode; label: string }[];
  handleSeekMode: (value: import("@/types/player/video.player").SeekMode) => void;
  eofMode: import("@/types/player/video.player").EndOfFileMode;
  eofOptions: readonly {
    value: import("@/types/player/video.player").EndOfFileMode;
    label: string;
  }[];
  handleEofMode: (value: import("@/types/player/video.player").EndOfFileMode) => void;
  settings: import("@/types/player/video.player").PlayerSettings;
  handleCheckboxChange: (pauseNextEpisode: boolean) => void;
  streaming: boolean;
  onPatchSettings: (patch: Partial<import("@/types/player/video.player").PlayerSettings>) => void;
  handleformat: (value: number) => string;
  autoHide: boolean;
  onAutoHide: (autoHide: boolean) => void;
  profile: import("@/types/player/video.player").PlayerProfileId;
  profileOptions: { value: import("@/types/player/video.player").PlayerProfileId; label: string }[];
  handleProfile: (value: import("@/types/player/video.player").PlayerProfileId) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Row label={t("player.media.settings.hwdec")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.hwdec")}
          value={hwdec}
          options={hwdecOptions}
          onChange={handleHwdec}
        />
      </Row>
      <Row label={t("player.media.settings.seek")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.seek")}
          value={seekMode}
          options={seekOptions}
          onChange={handleSeekMode}
        />
      </Row>
      <Row label={t("player.media.settings.eof")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.eof")}
          value={eofMode}
          options={eofOptions}
          onChange={handleEofMode}
        />
      </Row>
      <Row label={t("player.media.settings.pause.next")}>
        <Checkbox
          checked={settings.pauseNextEpisode}
          onChange={handleCheckboxChange}
          aria-label={t("player.media.settings.pause.next")}
        />
      </Row>
      {streaming && (
        <Row label={t("player.media.settings.prefetch.next")}>
          <Checkbox
            checked={settings.prefetchNextStream}
            onChange={(prefetchNextStream) => onPatchSettings({ prefetchNextStream })}
            aria-label={t("player.media.settings.prefetch.next")}
          />
        </Row>
      )}
      <PlayerSlider
        label={t("player.media.settings.fade")}
        min={0}
        max={MAX_FADE_SECONDS}
        step={1}
        value={settings.fadeSeconds}
        format={handleformat}
        onChange={(fadeSeconds) => onPatchSettings({ fadeSeconds })}
      />
      <Row label={t("player.media.settings.autohide")}>
        <Checkbox
          checked={autoHide}
          onChange={onAutoHide}
          aria-label={t("player.media.settings.autohide")}
        />
      </Row>
      <Row label={t("player.media.settings.pause.click")}>
        <Checkbox
          checked={settings.pauseOnVideoClick}
          onChange={(pauseOnVideoClick) => onPatchSettings({ pauseOnVideoClick })}
          aria-label={t("player.media.settings.pause.click")}
        />
      </Row>
      {!streaming && (
        <Row label={t("player.media.settings.profile")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.profile")}
            value={profile}
            options={profileOptions}
            onChange={handleProfile}
          />
        </Row>
      )}
    </div>
  );
}

function renderPart3({
  t,
  streaming,
  settings,
  onPatchSettings,
  handleT,
}: {
  t: ReturnType<typeof useI18n>["t"];
  streaming: boolean;
  settings: import("@/types/player/video.player").PlayerSettings;
  onPatchSettings: (patch: Partial<import("@/types/player/video.player").PlayerSettings>) => void;
  handleT: (value: number) => string;
}) {
  return (
    <Section title={t("player.media.settings.chapters")}>
      {!streaming && (
        <Row label={t("player.media.settings.sectionDetection")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.sectionDetection")}
            value={settings.sectionDetection}
            options={[
              { value: "off", label: t("player.media.settings.sectionDetection.off") },
              { value: "missing", label: t("player.media.settings.sectionDetection.missing") },
              { value: "prefer", label: t("player.media.settings.sectionDetection.prefer") },
            ]}
            onChange={(sectionDetection) =>
              onPatchSettings({
                sectionDetection: sectionDetection,
              })
            }
          />
        </Row>
      )}
      {!streaming && (
        <Row label={t("player.media.settings.sectionFilter")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.sectionFilter")}
            value={settings.sectionFilter}
            options={[
              { value: "off", label: t("player.media.settings.sectionFilter.off") },
              { value: "percent", label: t("player.media.settings.sectionFilter.percent") },
              { value: "on", label: t("player.media.settings.sectionFilter.on") },
            ]}
            onChange={(sectionFilter) =>
              onPatchSettings({
                sectionFilter: sectionFilter,
              })
            }
          />
        </Row>
      )}
      <PlayerSlider
        label={t("player.media.settings.chapter.offset")}
        min={-MAX_CHAPTER_OFFSET}
        max={MAX_CHAPTER_OFFSET}
        step={1}
        value={settings.chapterOffset}
        format={handleT}
        onChange={(chapterOffset) => onPatchSettings({ chapterOffset })}
      />
    </Section>
  );
}

function renderAudio({
  t,
  streaming,
  settings,
  onPatchSettings,
  languageOptions,
}: {
  t: ReturnType<typeof useI18n>["t"];
  streaming: boolean;
  settings: import("@/types/player/video.player").PlayerSettings;
  onPatchSettings: (patch: Partial<import("@/types/player/video.player").PlayerSettings>) => void;
  languageOptions: { value: string; label: string }[];
}) {
  return (
    <Section title={t("player.media.settings.audio")}>
      <AudioDevice
        value={settings.audioDevice}
        onChange={(audioDevice) => onPatchSettings({ audioDevice })}
      />
      {!streaming && (
        <Row label={t("player.media.settings.audioLanguage")}>
          <Select
            label={t("player.media.settings.audioLanguage")}
            value={settings.audioLanguage}
            options={
              languageOptions.some((option) => option.value === settings.audioLanguage)
                ? languageOptions
                : [
                    ...languageOptions,
                    { value: settings.audioLanguage, label: settings.audioLanguage },
                  ]
            }
            onChange={(value) => onPatchSettings({ audioLanguage: value })}
          />
        </Row>
      )}
      <Row label={t("player.media.settings.loudnorm")}>
        <Checkbox
          checked={settings.loudnorm}
          onChange={(value) => onPatchSettings({ loudnorm: value })}
          aria-label={t("player.media.settings.loudnorm")}
        />
      </Row>
    </Section>
  );
}

function renderPart4({
  t,
  streaming,
  settings,
  languageOptions,
  onPatchSettings,
  fontOptions,
}: {
  t: ReturnType<typeof useI18n>["t"];
  streaming: boolean;
  settings: import("@/types/player/video.player").PlayerSettings;
  languageOptions: { value: string; label: string }[];
  onPatchSettings: (patch: Partial<import("@/types/player/video.player").PlayerSettings>) => void;
  fontOptions: { value: string; label: string }[];
}) {
  return (
    <Section title={t("player.media.settings.subtitles")}>
      {!streaming && (
        <Row label={t("player.media.settings.subtitleLanguage")}>
          <Select
            label={t("player.media.settings.subtitleLanguage")}
            value={settings.subtitleLanguage}
            options={
              languageOptions.some((option) => option.value === settings.subtitleLanguage)
                ? languageOptions
                : [
                    ...languageOptions,
                    { value: settings.subtitleLanguage, label: settings.subtitleLanguage },
                  ]
            }
            onChange={(value) => onPatchSettings({ subtitleLanguage: value })}
          />
        </Row>
      )}
      <PlayerSlider
        label={t("player.media.subtitles.size")}
        min={10}
        max={48}
        step={1}
        value={settings.subFontSize}
        format={(value) => `${value}px`}
        onChange={(value) => onPatchSettings({ subFontSize: value })}
      />
      <Row label={t("player.media.subtitles.font")}>
        <Select
          className="flex-1"
          label={t("player.media.subtitles.font")}
          value={settings.subFontFamily}
          options={fontOptions}
          onChange={(value) => onPatchSettings({ subFontFamily: value })}
        />
      </Row>
      <Row label={t("player.media.subtitles.color")}>
        <ColorInput
          value={settings.subColor}
          label={t("player.media.subtitles.color")}
          onChange={(value) => onPatchSettings({ subColor: value })}
        />
      </Row>
      <Row label={t("player.media.subtitles.background")}>
        <ColorInput
          value={settings.subBgColor}
          label={t("player.media.subtitles.background")}
          onChange={(value) => onPatchSettings({ subBgColor: value })}
        />
      </Row>
      <PlayerSlider
        label={t("player.media.subtitles.background.opacity")}
        min={0}
        max={100}
        step={1}
        value={settings.subBgOpacity}
        format={(value) => `${Math.round(value)}%`}
        onChange={(value) => onPatchSettings({ subBgOpacity: value })}
      />
    </Section>
  );
}

function renderPart5({
  t,
  settings,
  onPatchSettings,
  primOptions,
  trcOptions,
  tonemapOptions,
}: {
  t: ReturnType<typeof useI18n>["t"];
  settings: import("@/types/player/video.player").PlayerSettings;
  onPatchSettings: (patch: Partial<import("@/types/player/video.player").PlayerSettings>) => void;
  primOptions: {
    value: "auto" | "bt.2020" | "bt.709" | "dci-p3" | "display-p3";
    label: "auto" | "bt.2020" | "bt.709" | "dci-p3" | "display-p3";
  }[];
  trcOptions: {
    value: "auto" | "bt.1886" | "gamma2.2" | "hlg" | "linear" | "pq" | "srgb";
    label: "auto" | "bt.1886" | "gamma2.2" | "hlg" | "linear" | "pq" | "srgb";
  }[];
  tonemapOptions: readonly { value: "auto" | "manual"; label: string }[];
}) {
  return (
    <>
      <Section title={t("player.media.settings.filters")}>
        <Row label={t("player.media.settings.deband")}>
          <Checkbox
            checked={settings.deband}
            onChange={(deband) => onPatchSettings({ deband })}
            aria-label={t("player.media.settings.deband")}
          />
        </Row>
        <PlayerSlider
          label={t("player.media.settings.brightness")}
          min={0}
          max={200}
          step={1}
          value={settings.brightness}
          format={(value) => `${value}%`}
          onChange={(value) => onPatchSettings({ brightness: value })}
        />
        <PlayerSlider
          label={t("player.media.settings.contrast")}
          min={0}
          max={200}
          step={1}
          value={settings.contrast}
          format={(value) => `${value}%`}
          onChange={(value) => onPatchSettings({ contrast: value })}
        />
        <PlayerSlider
          label={t("player.media.settings.saturation")}
          min={0}
          max={200}
          step={1}
          value={settings.saturation}
          format={(value) => `${value}%`}
          onChange={(value) => onPatchSettings({ saturation: value })}
        />
        <PlayerSlider
          label={t("player.media.settings.hue")}
          min={-100}
          max={100}
          step={1}
          value={settings.hue}
          format={(value) => `${value}`}
          onChange={(value) => onPatchSettings({ hue: value })}
        />
      </Section>
      <Section title={t("player.media.settings.image")}>
        <Row label={t("player.media.settings.target.prim")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.target.prim")}
            value={settings.targetPrim}
            options={primOptions}
            onChange={(value) => onPatchSettings({ targetPrim: value })}
          />
        </Row>
        <Row label={t("player.media.settings.target.trc")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.target.trc")}
            value={settings.targetTrc}
            options={trcOptions}
            onChange={(value) => onPatchSettings({ targetTrc: value })}
          />
        </Row>
        <Row label={t("player.media.settings.tonemap")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.tonemap")}
            value={settings.toneMap}
            options={tonemapOptions}
            onChange={(value) => onPatchSettings({ toneMap: value })}
          />
        </Row>
        {settings.toneMap === "manual" && (
          <>
            <PlayerSlider
              label={t("player.media.settings.target.peak")}
              min={100}
              max={10_000}
              step={50}
              value={settings.targetPeak}
              format={(value) => `${Math.round(value)} nits`}
              onChange={(value) => onPatchSettings({ targetPeak: value })}
            />
            <Row label={t("player.media.settings.hdr.compute.peak")}>
              <Checkbox
                checked={settings.hdrComputePeak}
                onChange={(value) => onPatchSettings({ hdrComputePeak: value })}
                aria-label={t("player.media.settings.hdr.compute.peak")}
              />
            </Row>
          </>
        )}
      </Section>
    </>
  );
}

function renderPart6({
  handleClick,
  t,
}: {
  handleClick: () => void;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <Button className="h-auto px-2 py-1 text-xs" onClick={handleClick}>
      {t("player.media.settings.reset")}
    </Button>
  );
}
