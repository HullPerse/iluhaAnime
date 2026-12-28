import { useI18n } from "@/hooks/i18n.hook";

export function NovelBadge({ visible }: { visible?: boolean | undefined }) {
  const { t } = useI18n();

  return visible ? (
    <span className="windows95-small-border bg-field text-text absolute bottom-1 left-1 px-1 text-xs">
      {t("manga.novel.label")}
    </span>
  ) : null;
}
