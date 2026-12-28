import { useMemo } from "react";

import { anilistApi } from "@/api/anilist.api";
import { characterRoleLabels } from "@/config/system/labels.config";
import { MEDIA_PAGE_SIZE } from "@/config/system/pagination.config";
import { useAppInfiniteQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { uniqueById } from "@hullperse/hp_utils/array";
import { isArray, isError } from "@hullperse/hp_utils/is";
import type { AniListOverlayContext, AniListOverlayScreen } from "@/types/anilist/anilist.ui";

import { CreditSection } from "@/routes/components/anilist/detail/credit.section.detail";
import { PersonFavButton } from "@/routes/components/anilist/detail/favbutton.detail";
import { DetailProfileHeader } from "@/routes/components/anilist/detail/profile.header.detail";
import { DetailError } from "@/routes/components/anilist/detail/state/error.state";
import { DetailLoading } from "@/routes/components/anilist/detail/state/loading.state";

export function CharacterScreen({
  screen,
  context,
}: {
  screen: Extract<AniListOverlayScreen, { kind: "character" }>;
  context: AniListOverlayContext;
}) {
  const { t } = useI18n();
  const query = useAppInfiniteQuery("slow", {
    queryKey: queryKeys.characterDetail(screen.id),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => anilistApi.getCharacterDetail(screen.id, pageParam),
    getNextPageParam: (lastPage, pages) =>
      (isArray(lastPage?.media) ? lastPage.media.length : 0) < MEDIA_PAGE_SIZE
        ? undefined
        : pages.length + 1,
  });

  const media = useMemo<import("@/types/anilist/anilist").AniMediaEdge[]>(
    () =>
      uniqueById(
        (query.data?.pages ?? []).flatMap((page) => (page ? page.media : [])),
        (item) => item.id,
      ),
    [query.data],
  );
  const profile = query.data?.pages.at(0);
  const roleLabel = screen.role ? characterRoleLabels[screen.role] : undefined;

  if (query.isLoading) {
    return <DetailLoading />;
  }

  if (query.isError) {
    return (
      <DetailError
        message={isError(query.error) ? query.error.message : undefined}
        onRetry={() => query.refetch()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2 p-1">
      <DetailProfileHeader
        image={profile?.image ?? null}
        name={profile?.name ?? screen.name}
        nativeName={profile?.native_name ?? null}
        roleLabel={roleLabel ? t(roleLabel) : undefined}
        favourites={profile?.favourites ?? null}
        siteUrl={profile?.site_url ?? null}
        favButton={
          context.isLoggedIn ? (
            <PersonFavButton
              id={screen.id}
              favouriteIds={context.favouriteCharacterIds}
              labelled
              onToggle={(id) => context.onCharacterFavouriteToggle?.(id)}
            />
          ) : undefined
        }
      />

      {screen.voiceActors.length > 0 && (
        <CreditSection
          header={t("anilist.characters.voice.actors")}
          items={screen.voiceActors.map((voiceActor) => ({
            id: voiceActor.id,
            image: voiceActor.image,
            label: voiceActor.name,
            sublabel: voiceActor.native_name ?? undefined,
          }))}
          onSelect={(item) => context.onPush({ kind: "staff", id: item.id, name: item.label })}
        />
      )}

      <CreditSection
        media
        header={t("anilist.characters.appears.in", { count: media.length })}
        emptyLabel={t("anilist.characters.none")}
        items={media.map((item) => ({ id: item.id, image: item.cover_url, label: item.title }))}
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        onShowMore={() => query.fetchNextPage()}
        onSelect={(item) => context.onPush({ kind: "anime", id: item.id, name: item.label })}
      />
    </div>
  );
}
