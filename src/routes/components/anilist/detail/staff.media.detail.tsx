import type { InfiniteData, InfiniteQueryObserverResult } from "@tanstack/react-query";
import type { AniStaffDetail } from "@/types/anilist/anilist";
import type { CreditItem } from "@/types/core/credit.section.detail";
import { useCallback, useMemo } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { uniqueById } from "@hullperse/hp_utils/array";
import type { StaffPage } from "@/types/anilist/anilist.ui";
import type { AniListOverlayContext } from "@/types/anilist/anilist.ui";

import { CreditSection } from "@/routes/components/anilist/detail/credit.section.detail";

export function StaffMediaSection({
  query,
  context,
}: {
  query: StaffPage;
  context: AniListOverlayContext;
}) {
  const { t } = useI18n();
  const media = useMemo<import("@/types/anilist/anilist").AniStaffMediaEdge[]>(
    () =>
      uniqueById(
        (query.data?.pages ?? []).flatMap((page) => (page ? page.media : [])),
        (item) => item.id,
      ),
    [query.data],
  );

  const handleFetchNextPage = useCallback<
    () => Promise<InfiniteQueryObserverResult<InfiniteData<AniStaffDetail, unknown>, Error>>
  >(() => query.fetchNextPage(), [query]);
  const handlePush = useCallback<(item: CreditItem) => void>(
    (item) => context.onPush({ kind: "anime", id: item.id, name: item.label }),
    [context],
  );

  return (
    <CreditSection
      media
      header={t("anilist.characters.anime.of", {
        count: query.data?.pages[0]?.media_count || media.length,
      })}
      items={media.map((item) => ({ id: item.id, image: item.cover_url, label: item.title }))}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      onShowMore={handleFetchNextPage}
      onSelect={handlePush}
    />
  );
}
