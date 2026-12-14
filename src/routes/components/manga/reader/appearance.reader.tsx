import { useCell } from "@hullperse/hp_utils/react";

import Select from "@/components/ui/select.component";
import Slider from "@/components/ui/range.component";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const frameDesigns = ["none", "dark", "light", "shadow", "win95", "gold", "inset"] as const;

type ReaderFrame = (typeof frameDesigns)[number];

export function ReaderPageRadius({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const { t } = useI18n();

  return (
    <Slider
      label={t("manga.reader.pageRadius")}
      min={0}
      max={32}
      step={1}
      suffix="px"
      value={value}
      onChange={onChange}
    />
  );
}

export function ReaderFrameControl() {
  const current = useCell(settingsAtoms.mangaReaderFrame);

  return (
    <ReaderFrameSelect
      value={current}
      onChange={(mangaReaderFrame) => patchSettings({ mangaReaderFrame })}
    />
  );
}

export function ReaderFrameSelect({
  value,
  onChange,
}: {
  value: ReaderFrame;
  onChange: (value: ReaderFrame) => void;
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
