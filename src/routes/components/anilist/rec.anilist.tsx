import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { Star } from "lucide-react";

import { EmptyState } from "@/components/shared/state/empty.state";

import { TabLoader } from "@/components/shared/loader/tab.loader";
import Modal from "@/components/shared/modal.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { hasRating } from "@/lib/anilist/anilist.score.utils";
import { enterOrSpace } from "@/lib/ui/keyboard.utils";
import type { AniRecProps as Props } from "@/types/anilist/anilist.ui";

function AniListRecsModal({
  open,
  loading,
  recommendations,
  watchedIds,
  onClose,
  onAnimeClick,
}: Props) {
  const { t } = useI18n();

  if (!open) return null;

  const visible = recommendations.filter((r) => !watchedIds.has(r.id));
  const listEmpty = !loading && visible.length === 0;
  const listReady = !loading && !listEmpty;

  return (
    <Modal header={t("anilist.recs.title")} onClose={onClose} className="w-3xl">
      {loading && <TabLoader className="flex-1" />}
      {listEmpty && <EmptyState icon={Star} title={t("anilist.recs.empty")} />}
      {listReady && (
        <div className="flex flex-col gap-1">
          {visible.map((r) => (
            <AniListMediaMenu
              key={r.id}
              media={r}
              onOpen={() => {
                onClose();
                onAnimeClick(r.id);
              }}
            >
              <div
                className="windows95-active-border bg-primary hover:bg-surface flex flex-row items-center gap-2 p-1 hover:cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={r.title}
                onClick={() => {
                  onClose();
                  onAnimeClick(r.id);
                }}
                onKeyDown={enterOrSpace(() => {
                  onClose();
                  onAnimeClick(r.id);
                })}
              >
                {r.cover_url && (
                  <ImageComponent
                    src={r.cover_url}
                    alt="cover_url"
                    className="windows95-active-border h-18 w-13 shrink-0"
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="windows95-text truncate text-xs font-bold" title={r.title}>
                    {r.title}
                  </span>
                  <div className="windows95-text flex flex-row gap-2 text-xs">
                    {hasRating(r.score) && (
                      <span>
                        <Star className="inline size-2.5" /> {r.score}
                      </span>
                    )}
                    {r.format && <span>{r.format}</span>}
                    {typeof r.episodes === "number" && r.episodes > 0 && (
                      <span>
                        {r.episodes} {t("anilist.details.eps.short")}
                      </span>
                    )}
                  </div>
                </div>
                <span className="windows95-text flex shrink-0 flex-row items-center gap-1 text-xs">
                  <Star className="size-3" /> {r.recommendation_rating}
                </span>
              </div>
            </AniListMediaMenu>
          ))}
        </div>
      )}
    </Modal>
  );
}

export default AniListRecsModal;
