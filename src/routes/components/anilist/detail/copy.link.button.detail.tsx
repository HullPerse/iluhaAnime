import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { Check, Link2 } from "lucide-react";
import { useCallback } from "react";

import { useClipboard } from "@/hooks/clipboard.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { buildAnimeLink } from "@/lib/core/system/deeplink.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { AniListId } from "@/types/core/types";
import { Button } from "@/components/ui/button.component";

export function CopyLinkButton({ animeId }: { animeId: number }) {
  const { t } = useI18n();
  const { copied: linkCopied, copy } = useClipboard(1500);
  const copyLink = useCallback<() => void>(() => {
    ignore(copy(buildAnimeLink(animeId as AniListId)));
  }, [animeId, copy]);

  const handleClick = useCallback<
    (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (e) => {
      e.stopPropagation();
      copyLink();
    },
    [copyLink],
  );

  return (
    <Button
      variant="bare"
      size="none"
      hint={t("anilist.details.copy.link")}
      onClick={handleClick}
      className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
    >
      {linkCopied ? (
        <Check className="size-2.5" aria-hidden />
      ) : (
        <Link2 className="size-2.5" aria-hidden />
      )}
    </Button>
  );
}
