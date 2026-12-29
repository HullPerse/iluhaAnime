import { useI18n } from "@/hooks/i18n.hook";
import type { TranslationKey } from "@/types/core/i18n";
import type { ResetSectionId } from "@/types/core/reset";

import { SectionResetButton } from "@/routes/components/settings/reset.settings";

export function NotificationsHeader({
  titleKey,
  sectionId,
}: {
  titleKey: TranslationKey;
  sectionId: ResetSectionId;
}) {
  const { t } = useI18n();

  return (
    <div className="ui-titlebar group flex items-center justify-between gap-1">
      <span className="text-title-text font-bold">{t(titleKey)}</span>
      <SectionResetButton sectionId={sectionId} />
    </div>
  );
}
