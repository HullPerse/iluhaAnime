import { useI18n } from "@/hooks/i18n.hook";

export function KeybindsEmpty({ visibleTotal }: { visibleTotal: number }) {
  const { t } = useI18n();

  if (visibleTotal > 0) return null;

  return (
    <span className="windows95-text text-hint px-1 py-0.5 text-xs">
      {t("settings.keybinds.empty")}
    </span>
  );
}
