import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback } from "react";
import { cn } from "cn";
import { Heart } from "lucide-react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

export function FavHeartButton({
  isFavorite,
  loading,
  onToggle,
}: {
  isFavorite: boolean;
  loading: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();

  const handleClick = useCallback<
    (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (e) => {
      e.stopPropagation();
      onToggle();
    },
    [onToggle],
  );

  return (
    <Button
      variant="bare"
      size="none"
      hint={isFavorite ? t("anilist.details.remove.fav") : t("anilist.details.add.fav")}
      disabled={loading}
      onClick={handleClick}
      className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px disabled:cursor-default disabled:brightness-90"
    >
      {loading ? (
        <SmallLoader size={2} />
      ) : (
        <Heart className={cn("size-2.5", isFavorite ? "fill-red-500 text-red-500" : "text-text")} />
      )}
    </Button>
  );
}
