import Slider from "@/components/ui/range.component";
import { useI18n } from "@/hooks/i18n.hook";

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
