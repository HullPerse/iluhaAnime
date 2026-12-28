import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { CopyLinkButton } from "@/routes/components/anilist/detail/copy.link.button.detail";
import { FavHeartButton } from "@/routes/components/anilist/detail/fav.heart.button.detail";
import { useI18n } from "@/hooks/i18n.hook";

export function ShellHeaderActions({
  animeId,
  favoriteLoading,
  hasAnime,
  isFavorite,
  isLoggedIn,
  onToggle,
  siteId,
}: {
  animeId: number;
  favoriteLoading: boolean;
  hasAnime: boolean;
  isFavorite: boolean;
  isLoggedIn: boolean;
  onToggle: () => void;
  siteId: number;
}) {
  const { t } = useI18n();

  const handleClick = useCallback<
    (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (e) => {
      e.stopPropagation();
      openUrl(`https://anilist.co/anime/${siteId}`);
    },
    [siteId],
  );

  return (
    <>
      <CopyLinkButton animeId={animeId} />
      {isLoggedIn && hasAnime && (
        <FavHeartButton isFavorite={isFavorite} loading={favoriteLoading} onToggle={onToggle} />
      )}
      <Button
        variant="bare"
        size="none"
        hint={t("anilist.controls.open.site")}
        onClick={handleClick}
        className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
      >
        <ExternalLink className="size-2.5" />
      </Button>
    </>
  );
}
