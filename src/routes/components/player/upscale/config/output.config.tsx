import Select from "@/components/ui/select.component";
import { RESOLUTIONS, UPSCALER_OPTIONS } from "@/config/settings/options.config";
import { useI18n } from "@/hooks/i18n.hook";
import { toLocaleKey } from "@/lib/locale/key.utils";
import FFMPEG from "@/routes/components/player/ffmpeg.player";

function OutputConfig({
  t,
  resolution,
  setResolution,
  upscaler,
  setUpscaler,
  ffmpegStatus,
  setFfmpegStatus,
}: {
  t: ReturnType<typeof useI18n>["t"];
  resolution: string;
  setResolution: (value: string) => void;
  upscaler: string;
  setUpscaler: (value: string) => void;
  ffmpegStatus: "checking" | "downloading" | "missing" | "ok";
  setFfmpegStatus: (status: "checking" | "downloading" | "missing" | "ok") => void;
}) {
  return (
    <>
      <span className="windows95-text text-xs">{t("player.upscale.resolution")}</span>
      <Select
        value={resolution}
        onChange={setResolution}
        options={RESOLUTIONS.map((o) => ({ ...o, label: t(toLocaleKey(o.label)) }))}
      />

      <span className="windows95-text text-xs">{t("player.upscale.upscaler")}</span>
      <Select
        value={upscaler}
        onChange={setUpscaler}
        options={UPSCALER_OPTIONS.map((o) => ({ ...o, label: t(toLocaleKey(o.label)) }))}
      />
      {upscaler === "ffmpeg" && <FFMPEG status={ffmpegStatus} setStatus={setFfmpegStatus} />}

      {upscaler === "anime4k" && (
        <span className="windows95-text text-xs">{t("player.upscale.requires.vulkan")}</span>
      )}

      <span className="windows95-text text-xs">{t("player.upscale.fps")}</span>
    </>
  );
}

export default OutputConfig;
