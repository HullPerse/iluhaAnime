import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { ResetSettingsProps } from "@/types/ui/player/settings";

export function ResetSettingsButton({ handleClick }: ResetSettingsProps) {
  const { t } = useI18n();

  return (
    <Button className="h-auto px-2 py-1 text-xs" onClick={handleClick}>
      {t("player.media.settings.reset")}
    </Button>
  );
}
