import {
  CRT_CURVATURE_LABELS,
  CRT_CURVATURES,
  PLAYER_CABINET_IDS,
  PLAYER_CABINETS,
  PLAYER_MODE_IDS,
  PLAYER_MODES,
} from "@/config/settings/modes.config";
import { PLAYER_FONT_OPTIONS } from "@/config/player/fonts.config";
import { PLAYER_LANGUAGE_CODES } from "@/config/player/languages.config";
import { PLAYER_PROFILE_IDS } from "@/config/settings/profiles.config";
import type { useI18n } from "@/hooks/i18n.hook";
import type {
  EndOfFileMode,
  HwdecMode,
  PlayerCabinetId,
  PlayerModeId,
  PlayerSettings,
  PlayerSettingsTab,
  SeekMode,
} from "@/types/player/video.player";

export const SETTINGS_TABS: readonly {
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

export function playerSettingsOptions(t: ReturnType<typeof useI18n>["t"]) {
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
  const modeOptions = PLAYER_MODE_IDS.map((id: PlayerModeId) => ({
    value: id,
    label: t(PLAYER_MODES[id].labelKey),
  }));
  const cabinetOptions = PLAYER_CABINET_IDS.map((id: PlayerCabinetId) => ({
    value: id,
    label: t(PLAYER_CABINETS[id]),
  }));
  const curvatureOptions = CRT_CURVATURES.map((value) => ({
    value: String(value),
    label: t(CRT_CURVATURE_LABELS[value]),
  }));

  return {
    languageOptions,
    fontOptions,
    hwdecOptions,
    seekOptions,
    eofOptions,
    profileOptions,
    tonemapOptions,
    primOptions,
    trcOptions,
    modeOptions,
    cabinetOptions,
    curvatureOptions,
  };
}
