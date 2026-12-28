import type { SecResetBtnProps } from "@/types/ui/reset.settings";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { resetSection, sectionHasCustomReset } from "@/lib/core/system/reset.utils";

export function SectionResetButton({ sectionId }: SecResetBtnProps) {
  const { t } = useI18n();

  if (sectionHasCustomReset(sectionId)) return null;

  return (
    <Button
      size="icon"
      hint={t("settings.reset.section")}
      onClick={() => resetSection(sectionId)}
      className="size-6 opacity-0 transition-opacity group-hover:opacity-100"
    >
      <RefreshCw className="size-3" />
    </Button>
  );
}
