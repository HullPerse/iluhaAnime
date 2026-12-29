import type { Dispatch, SetStateAction } from "react";

import { ConfirmDialog } from "@/components/shared/confirm.component";
import { useI18n } from "@/hooks/i18n.hook";
import { removeCategory } from "@/store/category.store";

export function DeleteCategoryDialog({
  pendingDeleteCategory,
  setPendDeleteCat,
}: {
  pendingDeleteCategory: string | null;
  setPendDeleteCat: Dispatch<SetStateAction<string | null>>;
}) {
  const { t } = useI18n();

  return (
    pendingDeleteCategory && (
      <ConfirmDialog
        open
        title={t("player.route.delete.category.title")}
        message={t("player.route.delete.category.message")}
        confirmLabel={t("common.delete")}
        variant="destructive"
        onConfirm={() => {
          removeCategory(pendingDeleteCategory);
          setPendDeleteCat(null);
        }}
        onCancel={() => setPendDeleteCat(null)}
        onClose={() => setPendDeleteCat(null)}
      />
    )
  );
}
