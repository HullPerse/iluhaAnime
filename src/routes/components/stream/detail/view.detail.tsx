import type { QueryObserverResult } from "@tanstack/react-query";
import type { StreamTitle } from "@/types/player/stream";
import { useCallback } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Copy, Info } from "lucide-react";

import Modal from "@/components/shared/modal.component";
import { useI18n } from "@/hooks/i18n.hook";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { buildStreamLink } from "@/lib/core/system/deeplink.utils";
import { sourceOfMediaId } from "@/config/player/stream.sources.config";
import type { StreamHistoryEntry, StreamingAnime, StreamingEpisode } from "@/types/player/stream";
import type { useStreamTitle } from "@/hooks/stream/catalog.hook";

import StreamEpisodes from "@/routes/components/stream/episodes.stream";
import StreamHero from "@/routes/components/stream/hero.stream";
import { StreamError } from "@/routes/components/stream/states/error.states";
import { StreamInlineLoading } from "@/routes/components/stream/states/inline.loading.states";
import { HeaderAction } from "@/routes/components/stream/detail/header.action.detail";

const headerActionIcon = <Info className="size-2.5" />;
const iconValue = <Copy className="size-2.5" />;

export function StreamDetailView({
  anime,
  episode,
  episodes,
  onClose,
  onOpenAnilist,
  onPick,
  onPickNative,
  playingId,
  previews,
  history,
  slug,
  signedIn,
  title,
}: {
  anime: StreamingAnime | undefined;
  episode: StreamingEpisode | null;
  episodes: StreamingEpisode[] | undefined;
  onClose: () => void;
  onOpenAnilist: () => void;
  onPick: (episode: StreamingEpisode) => void;
  onPickNative: (episode: StreamingEpisode) => void;
  playingId: string | null;
  previews: Map<number, string>;
  history: ReadonlyMap<string, StreamHistoryEntry>;
  slug: string;
  signedIn: boolean;
  title: ReturnType<typeof useStreamTitle>;
}) {
  const { t } = useI18n();
  const titleLoading = title.isPending;
  const titleFailed = !titleLoading && (title.error !== null || anime === undefined);
  const detailReady = !titleLoading && !titleFailed;
  const copyLink = () => {
    writeText(buildStreamLink(anime?.slugUrl ?? slug, sourceOfMediaId(anime?.id))).catch(
      (error: unknown) => reportBackgroundError("stream.copy-link", error),
    );
  };

  const handleRefetch = useCallback<() => Promise<QueryObserverResult<StreamTitle, Error>>>(
    () => title.refetch(),
    [title],
  );
  const handleRetry = useCallback<() => Promise<QueryObserverResult<StreamTitle, Error>>>(
    () => title.refetch(),
    [title],
  );

  return (
    <Modal
      header={anime?.title ?? t("stream.detail.loading")}
      onClose={onClose}
      className="w-208 max-w-[94%]"
      headerActions={
        <>
          {anime?.anilistId && signedIn && (
            <HeaderAction
              title={t("stream.anilist.open")}
              onClick={onOpenAnilist}
              icon={headerActionIcon}
            />
          )}
          <HeaderAction title={t("stream.link.copy")} onClick={copyLink} icon={iconValue} />
        </>
      }
    >
      {titleLoading && (
        <div className="windows95-border bg-primary flex h-40 items-center justify-center">
          <StreamInlineLoading />
        </div>
      )}
      {titleFailed && (
        <StreamError
          title={t("stream.error.details")}
          detail={title.error?.message}
          onRetry={handleRefetch}
        />
      )}
      {detailReady && anime && (
        <div className="flex w-full min-w-0 flex-col gap-2">
          <StreamHero anime={anime} />

          <StreamEpisodes
            episodes={episodes ?? []}
            isPending={title.isPending}
            error={title.error}
            selectedId={playingId ?? episode?.id ?? null}
            loadingId={playingId}
            previews={previews}
            history={history}
            onPick={onPick}
            onPickNative={onPickNative}
            onRetry={handleRetry}
          />
        </div>
      )}
    </Modal>
  );
}
