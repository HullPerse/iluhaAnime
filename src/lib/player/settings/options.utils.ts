import { PLAYER_FONT_OPTIONS } from "@/config/player/fonts.config";
import { PLAYER_LANGUAGE_CODES } from "@/config/player/languages.config";
import type { useI18n } from "@/hooks/i18n.hook";
import type {
  HwdecMode,
  PlayerSettings,
  PlayerSettingsTab,
  SeekMode,
} from "@/types/player/video.player";

export const SETTINGS_TABS: readonly {
  id: PlayerSettingsTab;
  labelKey:
    | "player.media.settings.playback"
    | "player.media.settings.tab.sound"
    | "player.media.settings.image";
}[] = [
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
    { value: "no", label: t("player.media.settings.hwdec.no") },
  ];
  const seekOptions: readonly { value: SeekMode; label: string }[] = [
    { value: "keyframes", label: t("player.media.settings.seek.keyframes") },
    { value: "exact", label: t("player.media.settings.seek.exact") },
  ];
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
  return {
    languageOptions,
    fontOptions,
    hwdecOptions,
    seekOptions,
    tonemapOptions,
    primOptions,
    trcOptions,
  };
}
