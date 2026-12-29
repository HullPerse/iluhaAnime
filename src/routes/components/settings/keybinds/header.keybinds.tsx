import { useI18n } from "@/hooks/i18n.hook";

export function KeybindsHeader() {
  const { t } = useI18n();

  return (
    <div role="row" className="bg-surface flex items-center gap-2 px-1 py-0.5">
      <span role="columnheader" className="text-hint w-60 shrink-0 text-xs select-none">
        {t("settings.keybinds.column.binding")}
      </span>
      <span role="columnheader" className="text-hint min-w-0 flex-1 text-xs select-none">
        {t("settings.keybinds.column.action")}
      </span>
      <span role="columnheader" className="text-hint w-10 shrink-0 text-center text-xs select-none">
        {t("settings.keybinds.column.mode")}
      </span>
      <span className="w-14 shrink-0" aria-hidden="true" />
    </div>
  );
}
