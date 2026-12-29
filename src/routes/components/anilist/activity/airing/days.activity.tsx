import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import {
  airingCountdownSecs,
  formatAiringCountdown,
  formatAiringLocal,
} from "@/lib/core/anilist/airing.utils";
import { LOCAL_TIME_ZONE } from "@/lib/core/text/time.utils";
import { enterOrSpace } from "@/lib/ui/keyboard.utils";
import type { AiringDay } from "@/types/core/airing";
import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";

export function AiringDays({
  days,
  locale,
  nowMs,
  onAnimeClick,
}: {
  days: AiringDay[];
  locale: "ru";
  nowMs: number;
  onAnimeClick: (id: number) => void;
}) {
  const { t } = useI18n();

  return (
    <>
      {days.map((day) => (
        <section key={day.dayStartMs} className="mt-1 flex flex-col gap-0.5">
          <span className="windows95-text text-hint text-xs font-bold">
            {new Date(day.dayStartMs).toLocaleDateString(locale, {
              weekday: "long",
              day: "numeric",
              month: "short",
              timeZone: LOCAL_TIME_ZONE,
            })}
          </span>
          <div className="flex flex-col gap-0.5">
            {day.rows.map((row) => {
              const secs = airingCountdownSecs(row.airingAt, nowMs);
              const countdown = formatAiringCountdown(secs, t);

              return (
                <AniListMediaMenu
                  key={row.id}
                  media={{ id: row.id, title: row.title, media_type: "ANIME" }}
                  onOpen={() => onAnimeClick(row.id)}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={row.title}
                    data-vim-target="airing-item"
                    className="windows95-active-border bg-primary hover:bg-surface flex cursor-pointer items-center gap-2 px-1 py-1"
                    onClick={() => onAnimeClick(row.id)}
                    onKeyDown={enterOrSpace(() => onAnimeClick(row.id))}
                  >
                    {row.cover && (
                      <ImageComponent
                        src={row.cover}
                        alt="cover"
                        className="windows95-border h-10 w-7 shrink-0"
                      />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="windows95-font truncate text-xs font-bold">{row.title}</span>
                      <span className="text-hint windows95-font text-xs">
                        {row.episode != null
                          ? `${t("anilist.activity.episode", { n: row.episode })} - `
                          : ""}
                        {countdown
                          ? t("anilist.airing.in", { time: countdown })
                          : (formatAiringLocal(row.airingAt, locale) ?? t("anilist.airing.aired"))}
                      </span>
                    </div>
                  </div>
                </AniListMediaMenu>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
