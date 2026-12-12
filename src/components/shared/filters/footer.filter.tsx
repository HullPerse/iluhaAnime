import { Dices } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function FilterFooter({
  onRandom,
  randomPending = false,
  onReset,
  onApply,
}: {
  onRandom?: () => void;
  randomPending?: boolean;
  onReset: () => void;
  onApply: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="mt-3 flex justify-end gap-1">
      {onRandom && (
        <Button variant="outline" className="mr-auto" disabled={randomPending} onClick={onRandom}>
          <Dices className="size-3" aria-hidden />
          {t("common.filters.random")}
        </Button>
      )}
      <Button variant="outline" onClick={onReset}>
        {t("common.filters.reset")}
      </Button>
      <Button onClick={onApply}>{t("common.filters.apply")}</Button>
    </div>
  );
}
