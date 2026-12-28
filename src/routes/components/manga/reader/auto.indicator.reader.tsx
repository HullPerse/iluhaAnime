import { useCell } from "@hullperse/hp_utils/react";
import { ChevronsDown } from "lucide-react";
import { useI18n } from "@/hooks/i18n.hook";
import { settingsAtoms } from "@/store/settings.store";
import { readerAutoCornerClasses } from "@/config/manga/reader.chrome.config";

export function ReaderAutoIndicator({ running }: { running: boolean }) {
  const corner = useCell(settingsAtoms.mangaAutoCorner);
  const { t } = useI18n();

  if (!running || corner === "off") return null;

  return (
    <span
      aria-hidden
      data-reader-auto-indicator
      title={t("manga.reader.autoRunning")}
      className={`pointer-events-none absolute z-(--z-panel) rounded-full border border-white/15 bg-black/45 p-1 text-white/65 backdrop-blur-sm ${readerAutoCornerClasses[corner]}`}
    >
      <ChevronsDown className="size-3.5" />
    </span>
  );
}
