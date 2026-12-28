import type { InfiniteData, InfiniteQueryObserverResult } from "@tanstack/react-query";
import type { AniStaffDetail } from "@/types/anilist/anilist";
import type { CreditItem } from "@/types/core/credit.section.detail";
import { useCallback, useMemo } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { uniqueById } from "@hullperse/hp_utils/array";
import type { StaffPage } from "@/types/anilist/anilist.ui";
import type { AniListOverlayContext } from "@/types/anilist/anilist.ui";

import { CreditSection } from "@/routes/components/anilist/detail/credit.section.detail";

export function StaffCharsSec({
  query,
  context,
}: {
  query: StaffPage;
  context: AniListOverlayContext;
}) {
  const { t } = useI18n();
  const characters = useMemo<import("@/types/anilist/anilist").AniStaffCharacterEdge[]>(
    () =>
      uniqueById(
        (query.data?.pages ?? []).flatMap((page) => (page ? page.characters : [])),
        (character) => character.id,
      ),
    [query.data],
  );

  const handleFetchNextPage = useCallback<
    () => Promise<InfiniteQueryObserverResult<InfiniteData<AniStaffDetail, unknown>, Error>>
  >(() => query.fetchNextPage(), [query]);
  const handlePush = useCallback<(item: CreditItem) => void>(
    (item) => context.onPush({ kind: "character", id: item.id, name: item.label, voiceActors: [] }),
    [context],
  );

  return (
    <CreditSection
      header={t("anilist.characters.characters.of", {
        count: query.data?.pages[0]?.character_count || characters.length,
      })}
      items={characters.map((character) => ({
        id: character.id,
        image: character.image,
        label: character.name,
        favourite: context.favouriteCharacterIds?.has(character.id) ?? false,
      }))}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      onShowMore={handleFetchNextPage}
      onSelect={handlePush}
    />
  );
}
