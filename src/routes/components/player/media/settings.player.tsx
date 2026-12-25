import AudioDevice from "@/routes/components/player/media/audioDevice.player";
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
import { DEFAULT_PLAYER_SETTINGS } from "@/store/player.store";
import type {
  CrtCurvature,
  EndOfFileMode,
  HwdecMode,
  PlayerProfileId,
  PlayerSettings,
  SeekMode,
} from "@/types/player/videoPlayer";

import PlayerSlider from "@/routes/components/player/media/slider.player";

import { Section } from "@/routes/components/player/media/settings/section.settings";
import { Row } from "@/routes/components/player/media/settings/row.settings";
import { ColorInput } from "@/routes/components/player/media/settings/colorInput.settings";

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
  const hwdecOptions = [
    { value: "auto-safe", label: t("player.media.settings.hwdec.auto.safe") },
    { value: "d3d11va", label: t("player.media.settings.hwdec.d3d11va") },
    { value: "cuda", label: t("player.media.settings.hwdec.cuda") },
    { value: "no", label: t("player.media.settings.hwdec.no") },
  ] as const;
  const seekOptions = [
    { value: "keyframes", label: t("player.media.settings.seek.keyframes") },
    { value: "exact", label: t("player.media.settings.seek.exact") },
  ] as const;
  const eofOptions = [
    { value: "none", label: t("player.media.eof.none") },
    { value: "pause", label: t("player.media.eof.pause") },
    { value: "next", label: t("player.media.eof.next") },
    { value: "repeat", label: t("player.media.eof.repeat") },
  ] as const;
  const profileOptions = PLAYER_PROFILE_IDS.map((id) => ({
    value: id,
    label: t(`player.media.settings.profile.${id}` as const),
  }));
  const tonemapOptions = [
    { value: "auto", label: t("player.media.settings.tonemap.auto") },
    { value: "manual", label: t("player.media.settings.tonemap.manual") },
  ] as const;
  const primOptions = (["auto", "bt.709", "bt.2020", "dci-p3", "display-p3"] as const).map(
    (value) => ({ value, label: value })
  );
  const trcOptions = (["auto", "bt.1886", "srgb", "linear", "gamma2.2", "pq", "hlg"] as const).map(
    (value) => ({ value, label: value })
  );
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

  return (
    <div className="flex w-full flex-col gap-2">
      <Section title={t("player.media.settings.screen")}>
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
            onChange={(loupeMode) => onPatchSettings({ loupeMode })}
          />
        </Row>
        <Row label={t("player.media.settings.mode")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.mode")}
            value={settings.playerMode}
            options={modeOptions}
            onChange={(value) => onPatchSettings({ playerMode: value })}
          />
        </Row>
        <Row label={t("player.media.settings.cabinet")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.cabinet")}
            value={settings.cabinet}
            options={cabinetOptions}
            onChange={(value) => onPatchSettings({ cabinet: value })}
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
      </Section>
      <Section title={t("player.media.settings.playback")}>
        <Row label={t("player.media.settings.hwdec")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.hwdec")}
            value={hwdec}
            options={hwdecOptions}
            onChange={(value) => onHwdec(value)}
          />
        </Row>
        <Row label={t("player.media.settings.seek")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.seek")}
            value={seekMode}
            options={seekOptions}
            onChange={(value) => onSeekMode(value)}
          />
        </Row>
        <Row label={t("player.media.settings.eof")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.eof")}
            value={eofMode}
            options={eofOptions}
            onChange={(value) => onEofMode(value)}
          />
        </Row>
        <Row label={t("player.media.settings.pause.next")}>
          <Checkbox
            checked={settings.pauseNextEpisode}
            onChange={(pauseNextEpisode) => onPatchSettings({ pauseNextEpisode })}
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
          format={(value) =>
            value === 0
              ? t("player.media.settings.fade.off")
              : t("player.media.settings.fade.seconds", { value })
          }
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
              onChange={(value) => onProfile(value)}
            />
          </Row>
        )}
      </Section>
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
                  sectionDetection: sectionDetection as PlayerSettings["sectionDetection"],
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
                  sectionFilter: sectionFilter as PlayerSettings["sectionFilter"],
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
          format={(value) =>
            t("player.media.settings.chapter.offset.seconds", {
              value: value > 0 ? `+${value}` : String(value),
            })
          }
          onChange={(chapterOffset) => onPatchSettings({ chapterOffset })}
        />
      </Section>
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
            onChange={(value) => onPatchSettings({ subColor: value })}
          />
        </Row>
        <Row label={t("player.media.subtitles.background")}>
          <ColorInput
            value={settings.subBgColor}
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
      <Button
        className="h-auto px-2 py-1 text-xs"
        onClick={() => onPatchSettings({ ...DEFAULT_PLAYER_SETTINGS })}
      >
        {t("player.media.settings.reset")}
      </Button>
    </div>
  );
}

export default SettingsPanel;
