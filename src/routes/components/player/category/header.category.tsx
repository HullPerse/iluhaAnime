import type { MouseEvent as ReactMouseEvent } from "react";
import { ChevronDown, ChevronRight, X } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { setCategoryCollapsed } from "@/store/category.store";
import type { CategoryHeaderProps } from "@/types/ui/player/category";

const handleStopPropagation: (e: ReactMouseEvent<HTMLInputElement, MouseEvent>) => void = (e) =>
  e.stopPropagation();

export function CategoryHeader({
  category,
  open,
  setOpen,
  categoryId,
  handleEditIcon,
  editing,
  renameRef,
  editName,
  handleFinishEdit,
  setEditing,
  setEditName,
  handleStartEdit,
  count,
  onRemoveCategory,
}: CategoryHeaderProps) {
  const { t } = useI18n();

  return (
    <section className="windows95-text flex w-full items-center gap-1 px-0.5 py-0.5 text-left select-none">
      <Button
        variant="bare"
        size="none"
        aria-expanded={open}
        aria-label={category.name}
        className="windows95-text hover:bg-surface focus-visible:outline-text flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
        onClick={() => {
          const next = !open;
          setOpen(next);
          setCategoryCollapsed(categoryId, !next);
        }}
      >
        {open ? (
          <ChevronDown className="size-3 shrink-0" />
        ) : (
          <ChevronRight className="size-3 shrink-0" />
        )}
      </Button>
      <Button
        variant="bare"
        size="none"
        hint={t("player.category.change.icon")}
        className="shrink-0 cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          handleEditIcon();
        }}
      >
        <ImageComponent src={`/images/${category.icon}`} alt="" className="border-surface size-4" />
      </Button>
      {editing ? (
        <Input
          ref={renameRef}
          className="h-5 min-w-0 flex-1 text-xs"
          aria-label={t("player.category.rename")}
          value={editName}
          onClick={handleStopPropagation}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;

            if (e.key === "Enter") handleFinishEdit();

            if (e.key === "Escape") setEditing(false);
          }}
          onBlur={handleFinishEdit}
          onChange={(e) => setEditName(e.target.value)}
        />
      ) : (
        <Button
          variant="bare"
          size="none"
          type="button"
          className="w-fit truncate text-left select-none"
          title={category.name}
          onClick={(e) => {
            e.stopPropagation();
            handleStartEdit();
          }}
        >
          {category.name}
        </Button>
      )}
      <span className="text-hint ml-auto text-xs whitespace-nowrap select-none">{count}</span>
      <Button
        size="icon"
        className="size-5"
        hint={t("player.category.remove")}
        onClick={(e) => {
          e.stopPropagation();
          onRemoveCategory(category.id);
        }}
      >
        <X className="size-4" />
      </Button>
    </section>
  );
}
