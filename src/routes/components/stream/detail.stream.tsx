import { useCallback, useMemo, useState } from "react";

import { useAnilistSignedIn } from "@/hooks/anilist/session.hook";
import { useStreamEpSelect } from "@/hooks/stream/episode.selection.hook";
import { useStreamPlayer } from "@/hooks/stream/playback.hook";
import { useAnilistEpPrevs, useStreamHistory, useStreamTitle } from "@/hooks/stream/catalog.hook";
import { historyByEpisode } from "@/lib/core/anilist/history.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { streamStore } from "@/store/stream.store";
import type { StreamHistoryEntry } from "@/types/player/stream";

import AniListDetailModal from "@/routes/components/anilist/detail/modal.detail";
import { StreamDetailView } from "@/routes/components/stream/detail/view.detail";

const handleTag: () => undefined = () => undefined;
const handleGenre: () => undefined = () => undefined;

function StreamDetail({ slug }: { slug: string }) {
  const title = useStreamTitle(slug);
  const anime = title.data?.anime;
  const episodes = title.data?.episodes;
  const previews = useAnilistEpPrevs(anime?.anilistId);
  const signedIn = useAnilistSignedIn();
  const historyQuery = useStreamHistory(anime?.id ?? null);
  const history = useMemo<ReadonlyMap<string, StreamHistoryEntry>>(
    () => historyByEpisode(historyQuery.data ?? []),
    [historyQuery.data],
  );
  const latestEpisodeId = useMemo<string | null>(() => {
    let latest: StreamHistoryEntry | null = null;

    for (const row of historyQuery.data ?? []) {
      if (!latest || row.updatedAt > latest.updatedAt) latest = row;
    }

    return latest?.episodeId ?? null;
  }, [historyQuery.data]);
  const [anilistOpen, setAnilistOpen] = useState<boolean>(false);
  const [episode, setEpisode] = useStreamEpSelect(episodes, latestEpisodeId);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const { play } = useStreamPlayer({ anime, episodes, playingId, setPlayingId });

  const close = () => streamStore.selectedSlug.set(null);

  const handleSetAnilistOpen = useCallback<() => void>(
    () => setAnilistOpen(false),
    [setAnilistOpen],
  );

  if (anilistOpen && anime?.anilistId) {
    return (
      <AniListDetailModal
        animeId={anime.anilistId}
        isLoggedIn={signedIn}
        onTag={handleTag}
        onGenre={handleGenre}
        onBack={handleSetAnilistOpen}
        onClose={close}
      />
    );
  }

  return (
    <StreamDetailView
      anime={anime}
      episode={episode}
      episodes={episodes}
      onClose={close}
      onOpenAnilist={() => setAnilistOpen(true)}
      onPick={(picked) => {
        setEpisode(picked);
        ignore(play(picked, history.get(picked.id)));
      }}
      onPickNative={(picked) => {
        setEpisode(picked);
        ignore(play(picked, history.get(picked.id), true));
      }}
      playingId={playingId}
      previews={previews}
      history={history}
      slug={slug}
      signedIn={signedIn}
      title={title}
    />
  );
}

export default StreamDetail;
