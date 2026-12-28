import type { ReactNode } from "react";
import { useMemo, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { TrailerEmbed } from "@/components/shared/lightbox/trailer.embed.media";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attemptSequence } from "@hullperse/hp_utils/attempt";
import { buildEntryLookup } from "@/lib/anilist/entries.utils";
import { settingsAtoms } from "@/store/settings.store";
import { resolveDetailBack } from "@/lib/anilist/detail.back.utils";
import { useDetailScreens } from "@/hooks/anilist/detail.screens.hook";
import { useDetailPresence } from "@/hooks/anilist/detail.presence.hook";
import { ShellHeaderActions } from "@/routes/components/anilist/detail/shell.header.actions.detail";
import { useUserAnilistData } from "@/hooks/anilist/user.data.hook";
import type {
  AniDetailProps as DetailProps,
  AniListOverlayContext,
} from "@/types/anilist/anilist.ui";

import { OverlayScreens } from "./screens.detail";
import { AniListDetailView } from "./view.detail";
import type { DetailShellSlot } from "@/types/core/shell.detail";

function useDetailEntryContext(props: DetailProps) {
  const self = useUserAnilistData({ enabled: props.isLoggedIn });
  const fallbackLookup = useMemo<import("@/types/anilist/entries").EntryLookup | undefined>(
    () => (props.entryLookup ? undefined : buildEntryLookup(self.lists)),
    [props.entryLookup, self.lists],
  );
  const entryLookup = props.entryLookup ?? fallbackLookup;

  return {
    entryLookup,
    listEntry: props.listEntry ?? entryLookup?.get(props.animeId),
    scoreFormat: props.scoreFormat ?? self.user?.score_format ?? null,
  };
}

export function AnimeDetailShell({
  render,
  ...props
}: DetailProps & { render: (slot: DetailShellSlot) => ReactNode }) {
  const { t } = useI18n();
  const [trailer, setTrailer] = useState<{ animeId: number; youtubeId: string } | null>(null);
  const [favoriteLoading, setFavoriteLoading] = useState<boolean>(false);
  const trailerId =
    trailer !== null && trailer.animeId === props.animeId ? trailer.youtubeId : null;
  const isFavorite = props.favouriteIds?.has(props.animeId) ?? false;
  const toggleFavorite = async () => {
    if (favoriteLoading) return;
    setFavoriteLoading(true);
    await attemptSequence([() => props.onFavouriteToggle?.(props.animeId)], {
      onFinally: () => setFavoriteLoading(false),
    });
  };

  const anilistProxyUrl = useCell(settingsAtoms.anilistProxyUrl);
  const { entryLookup, listEntry, scoreFormat } = useDetailEntryContext(props);
  const query = useAppQuery("static", {
    queryKey: queryKeys.animeFull(props.animeId, anilistProxyUrl ?? "", props.isLoggedIn),
    queryFn: () => anilistApi.getAnimeFull(props.animeId),
    retry: 1,
  });
  useDetailPresence(query.data?.media, props.animeId);
  const { backScreen, openAnime, pushScreen, screenTop } = useDetailScreens(
    props.animeId,
    props.onRelated,
  );
  const screenContext: AniListOverlayContext = {
    isLoggedIn: props.isLoggedIn,
    favouriteCharacterIds: props.favouriteCharacterIds,
    favouriteStaffIds: props.favouriteStaffIds,
    onCharacterFavouriteToggle: props.onCharacterFavouriteToggle,
    onStaffFavouriteToggle: props.onStaffFavouriteToggle,
    onOpenAnime: openAnime,
    onPush: pushScreen,
  };
  const animeTitle =
    query.data?.media.title ??
    (query.isError ? t("anilist.details.load.error") : t("anilist.details.loading"));
  const title = screenTop?.name ?? animeTitle;
  const actions = screenTop ? undefined : (
    <ShellHeaderActions
      animeId={props.animeId}
      favoriteLoading={favoriteLoading}
      hasAnime={query.data != null}
      isFavorite={isFavorite}
      isLoggedIn={props.isLoggedIn}
      onToggle={toggleFavorite}
      siteId={query.data?.media.id ?? props.animeId}
    />
  );
  const onBack = resolveDetailBack(
    screenTop,
    trailerId,
    backScreen,
    () => setTrailer(null),
    props.onBack,
  );
  let body: ReactNode;

  if (screenTop) body = <OverlayScreens current={screenTop} context={screenContext} />;
  else if (trailerId != null) {
    body = <TrailerEmbed youtubeId={trailerId} title={t("anilist.details.trailer")} />;
  } else {
    body = (
      <AniListDetailView
        {...props}
        entryLookup={entryLookup}
        listEntry={listEntry}
        scoreFormat={scoreFormat}
        anime={query.data?.media}
        initialCharacters={query.data?.characters}
        initialRecommendations={query.data?.recommendations}
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        refetch={query.refetch}
        onTrailer={(youtubeId) => setTrailer({ animeId: props.animeId, youtubeId })}
        onPushScreen={pushScreen}
      />
    );
  }

  return (
    <>
      {render({
        title,
        actions,
        onBack,
        body,
      })}
    </>
  );
}
