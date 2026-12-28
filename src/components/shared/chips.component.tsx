import { X } from "lucide-react";

import { Button } from "@/components/ui/button.component";

import { useI18n } from "@/hooks/i18n.hook";
import { chipClass } from "@/lib/ui/chip.utils";

function ChipsRow({ items, onRemove }: { items: string[]; onRemove: (v: string) => void }) {
  const { t } = useI18n();

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1">
      {items.map((v) => (
        <Button
          variant="bare"
          size="none"
          key={v}
          type="button"
          data-vim-target="chip"
          className={chipClass}
          onClick={() => onRemove(v)}
          hint={`${t("common.delete")} ${v}`}
        >
          {v} <X className="size-3" aria-hidden />
        </Button>
      ))}
    </div>
  );
}

export default ChipsRow;
