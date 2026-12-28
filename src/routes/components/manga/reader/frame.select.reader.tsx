import Select from "@/components/ui/select.component";
import { readerPageFrames } from "@/config/manga/reader.config";
import { useI18n } from "@/hooks/i18n.hook";
import { keysOf } from "@/lib/core/hotkeys/keys.of.utils";
import type { SettingsDefaults } from "@/types/ui/settings";

const frameDesigns = keysOf(readerPageFrames);

export function ReaderFrameSelect({
  value,
  onChange,
}: {
  value: SettingsDefaults["mangaReaderFrame"];
  onChange: (value: SettingsDefaults["mangaReaderFrame"]) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="grid gap-1.5">
      <span>{t("manga.reader.frame")}</span>
      <Select
        label={t("manga.reader.frame")}
        value={value}
        onChange={onChange}
        options={frameDesigns.map((value) => ({ value, label: t(`manga.reader.frame.${value}`) }))}
      />
    </div>
  );
}
