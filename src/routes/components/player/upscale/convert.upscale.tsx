import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import { FORMAT_OPTIONS } from "@/config/settings/options.config";
import { useI18n } from "@/hooks/i18n.hook";

function ConvertUpscaleTab({
  targetFormat,
  setTargetFormat,
  copyStreams,
  setCopyStreams,
}: {
  targetFormat: string;
  setTargetFormat: (value: string) => void;
  copyStreams: boolean;
  setCopyStreams: (value: boolean) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-2 pt-2">
      <span className="windows95-text text-xs">{t("player.upscale.target.format")}</span>
      <Select value={targetFormat} onChange={setTargetFormat} options={FORMAT_OPTIONS} />

      <label className="windows95-text flex cursor-pointer items-center gap-2 text-xs select-none">
        <Checkbox checked={copyStreams} onChange={setCopyStreams} />
        <span>{t("player.upscale.copy.streams")}</span>
      </label>

      {!copyStreams && (
        <span className="windows95-text text-hint text-xs">{t("player.upscale.reencode")}</span>
      )}
    </div>
  );
}

export default ConvertUpscaleTab;
