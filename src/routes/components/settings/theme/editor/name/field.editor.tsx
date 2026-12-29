import type { ChangeEvent } from "react";

import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";

export function ThemeNameField({
  name,
  patchMode,
  onNameChange,
}: {
  name: string;
  patchMode: boolean;
  onNameChange: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
}) {
  const { t } = useI18n();

  return (
    <>
      <label className="windows95-text text-text flex items-center gap-2">
        <span className="w-24 shrink-0">{t("settings.theme.name")}</span>
        <Input
          value={name}
          disabled={patchMode}
          onChange={onNameChange}
          placeholder={t("settings.theme.name.placeholder")}
        />
      </label>
      {patchMode && <span className="text-hint text-xs">{t("settings.theme.patch.hint")}</span>}
    </>
  );
}
