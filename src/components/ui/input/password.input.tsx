import { Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function InputPasswordToggle({
  visible,
  disabled,
  onClick,
}: {
  visible: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const { t } = useI18n();

  return (
    <Button
      variant="bare"
      size="none"
      tabIndex={-1}
      disabled={disabled}
      hint={visible ? t("common.hide.password") : t("common.show.password")}
      aria-label={visible ? t("common.hide.password") : t("common.show.password")}
      className="text-hint windows95-text hover:text-text flex h-5 w-5 items-center justify-center"
      onClick={onClick}
    >
      {visible ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
    </Button>
  );
}
