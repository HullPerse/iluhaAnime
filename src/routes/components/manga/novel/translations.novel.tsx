import { Languages } from "lucide-react";
import { useRef } from "react";
import type { MangaChapter } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useDismissOnOutside } from "@/hooks/manga/reader/dismiss.hook";
import { readerButton } from "@/config/manga/reader.chrome.config";

export function Translations({
  versions,
  active,
  open,
  onToggle,
  onPick,
}: {
  versions: MangaChapter[];
  active: string;
  open: boolean;
  onToggle: () => void;
  onPick: (chapter: MangaChapter) => void;
}) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  useDismissOnOutside(open, root, onToggle);

  return (
    <div ref={root} className="relative">
      <Button
        variant="ghost"
        size="icon"
        className={readerButton}
        aria-expanded={open}
        hint={t("manga.novel.chooseTranslation")}
        onClick={onToggle}
      >
        <Languages aria-hidden />
      </Button>
      {open && (
        <div
          data-reader-ui
          className="ui-panel text-text absolute top-full right-0 z-(--z-raised) mt-1 flex max-h-72 w-56 flex-col text-xs"
        >
          <div className="ui-titlebar">{t("manga.novel.chooseTranslation")}</div>
          <ul className="min-h-0 overflow-y-auto p-1">
            {versions.map((row) => (
              <li key={row.id}>
                <Button
                  variant={row.id === active ? "outline" : "default"}
                  disabled={row.locked}
                  aria-current={row.id === active ? "true" : undefined}
                  className="w-full justify-start whitespace-normal"
                  onClick={() => onPick(row)}
                >
                  {row.group ?? `#${row.branch ?? row.id}`}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
