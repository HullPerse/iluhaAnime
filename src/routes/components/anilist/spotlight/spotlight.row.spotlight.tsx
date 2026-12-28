import { useCallback } from "react";
import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useRemoteImage } from "@/hooks/remote.image.hook";
import type { AniMedia } from "@/types/anilist/anilist";

export function SpotlightRow({
  media,
  countdown,
  onDetails,
}: {
  media: AniMedia;
  countdown: string;
  onDetails: (id: number) => void;
}) {
  const { t } = useI18n();
  const cover = useRemoteImage(media.cover_url);
  const meta = [media.season_year, media.score, ...media.genres.slice(0, 2)]
    .filter((part) => part !== null && part !== undefined && part !== "")
    .join(" - ");

  const handleDetails = useCallback<() => void>(() => onDetails(media.id), [onDetails, media]);
  const handleClick = useCallback<() => void>(() => onDetails(media.id), [onDetails, media]);

  return (
    <AniListMediaMenu media={media} onOpen={handleDetails}>
      <section className="windows95-border bg-field flex flex-row gap-2 p-1">
        {cover ? (
          <img src={cover} alt={media.title} className="h-20 w-14 shrink-0 object-cover" />
        ) : (
          <div className="bg-muted h-20 w-14 shrink-0" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="windows95-text truncate text-xs font-bold">{media.title}</span>
          {meta && <span className="windows95-text text-hint truncate text-xs">{meta}</span>}
          <span className="windows95-text text-hint text-xs">{countdown}</span>
          <div className="mt-auto flex flex-row gap-1">
            <Button className="h-5 px-1 text-xs" onClick={handleClick}>
              {t("anilist.spotlight.details")}
            </Button>
          </div>
        </div>
      </section>
    </AniListMediaMenu>
  );
}
