import { useCallback, useEffect, useRef } from "react";

import { streamApi } from "@/api/stream.api";
import { useI18n } from "@/hooks/i18n.hook";
import {
  emptyPrefs,
  withQuality,
  withSubVariant,
  withVariant,
} from "@/lib/player/stream.prefs.utils";
import { resolvePlayable } from "@/lib/player/stream.resolve.utils";
import { openNativeHlsPreview, openStream } from "@/lib/player/playback.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { pickSource, toVariantSources } from "@/lib/search/sources.utils";
import {
  buildWatchKey,
  defaultAudioLanguage,
  isSubtitleVariant,
} from "@/lib/player/stream.helpers.utils";
import { playbackProxyUrl } from "@/lib/player/stream.proxy.utils";
import { isEpisodeWatched } from "@/lib/core/anilist/history.utils";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { sourceOfMediaId, streamSourceConfig } from "@/config/player/stream.sources.config";
import { addNotification } from "@/store/notification.store";
import { getStreamProxyUrl, settingsAtoms } from "@/store/settings.store";
import { playerAtoms } from "@/store/player.store";
import type {
  StreamHistoryEntry,
  StreamingAnime,
  StreamingEpisode,
  StreamSourceId,
} from "@/types/player/stream";
import type { StreamOpen, StreamSource } from "@/types/player/video.player";

export function useStreamPlayer({
  anime,
  episodes,
  playingId,
  setPlayingId,
}: {
  anime: StreamingAnime | undefined;
  episodes: readonly StreamingEpisode[] | undefined;
  playingId: string | null;
  setPlayingId: (id: string | null) => void;
}) {
  const { t } = useI18n();
  const ownerRef = useRef<symbol | null>(null);
  const busyRef = useRef<boolean>(false);
  useEffect(() => {
    ownerRef.current = Symbol(anime?.id);
    busyRef.current = false;

    return () => {
      ownerRef.current = null;
      busyRef.current = false;
    };
  }, [anime?.id]);
  const play = useCallback<
    (target: StreamingEpisode, entry?: StreamHistoryEntry, nativeHls?: boolean) => Promise<void>
  >(
    async (
      target: StreamingEpisode,
      entry?: StreamHistoryEntry,
      nativeHls = false,
    ): Promise<void> => {
      const owner = ownerRef.current;

      const condition = !anime || playingId || !owner || busyRef.current;

      if (condition) return;
      busyRef.current = true;
      setPlayingId(target.id);
      const sourceId = sourceOfMediaId(anime.id);
      const sourceConfig = streamSourceConfig(sourceId);
      const watchKey = buildWatchKey(sourceId, anime.id, target.id);
      const resolved = await resolvePlayable(
        sourceId,
        anime.id,
        target.id,
        watchKey,
        isEpisodeWatched(entry),
        settingsAtoms.streamDefaultQuality.get(),
      );

      if (ownerRef.current !== owner) return;

      if (!("playable" in resolved)) {
        addNotification(
          t("stream.playFailed"),
          "error",
          resolved.failure || t("stream.error.noSources"),
        );
        busyRef.current = false;
        setPlayingId(null);

        return;
      }

      const { variant, source: preferred, sources, variants } = resolved.playable;
      const { prefs, resume } = resolved;
      const hls = sources.filter((source) => {
        const type = source.type.toLowerCase();
        return type === "hls" || type === "m3u8";
      });
      const nativeSource = nativeHls ? pickSource(hls, preferred.label) : undefined;
      const source = nativeSource ?? preferred;
      const useNative = nativeSource != null;
      const base = prefs ?? emptyPrefs(sourceId, anime.id);
      const audioLanguage =
        useNative && prefs?.audioLang ? prefs.audioLang : defaultAudioLanguage(source);
      const remembered = withQuality(
        isSubtitleVariant(variant) ? withSubVariant(base, variant) : withVariant(base, variant),
        source.label,
      );

      if (audioLanguage) remembered.audioLang = audioLanguage;
      const [, prefsFailure] = await attempt(
        streamApi.prefsSave(remembered, [
          "variantId",
          "subVariantId",
          "activeKind",
          "quality",
          ...(audioLanguage ? ["audioLang"] : []),
        ]),
      );

      if (ownerRef.current !== owner) return;

      if (prefsFailure) {
        addNotification(t("stream.playFailed"), "error", prefsFailure.message);
      }

      const request: StreamOpen = {
        sourceId,
        sourceName: sourceConfig.name,
        mediaId: anime.id,
        mediaTitle: anime.title,
        slug: anime.slugUrl,
        episodeId: target.id,
        episodeNumber: target.number,
        episodeTitle: target.title ?? "",
        cover: anime.cover,
        anilistId: anime.anilistId ?? null,
        watchKey,
        resume,
        paused: !useNative,
        headers: source.headers,
        proxyUrl: playbackProxyUrl(source.variantId, getStreamProxyUrl(sourceId), source.url),
        ...nativeOptions(useNative, sourceId, episodes),
        audioLanguage,
        hlsBitrate: source.hlsBitrate ?? null,
        quality: source.label,
        variantId: source.variantId,
        sources: useNative ? nativeVariantSources(hls) : toVariantSources(sources),
        variants,
        subtitles: source.subtitles,
        mediaUrl: source.url,
      };
      if (useNative) {
        ignore(
          openNativeHlsPreview(request).catch((error: unknown) => {
            addNotification(t("stream.playFailed"), "error", formatErrorDetail(error));
          }),
        );
        busyRef.current = false;
        setPlayingId(null);
        return;
      }
      const [, openFailure] = await attempt(openStream(request));

      if (ownerRef.current !== owner) return;
      busyRef.current = false;

      if (openFailure) addNotification(t("stream.playFailed"), "error", openFailure.message);
      setPlayingId(null);
    },
    [anime, episodes, playingId, setPlayingId, t],
  );

  return { play };
}

function nativeOptions(
  useNative: boolean,
  sourceId: StreamSourceId,
  episodes: readonly StreamingEpisode[] | undefined,
): Pick<StreamOpen, "catalogProxyUrl" | "nativeQueue"> {
  if (!useNative) return {};

  const catalogProxyUrl = getStreamProxyUrl(sourceId);

  if (!episodes) return { catalogProxyUrl };

  const settings = playerAtoms.settings.get();

  return {
    catalogProxyUrl,
    nativeQueue: {
      episodes: episodes.slice(0, 2048).map(({ id, number, title }) => ({ id, number, title })),
      eofMode: playerAtoms.eofMode.get(),
      pauseNext: settings.pauseNextEpisode,
      prefetch: settings.prefetchNextStream,
    },
  };
}

function nativeVariantSources(sources: StreamSource[]): StreamOpen["sources"] {
  return toVariantSources(sources).map((variant) => {
    const source = sources.find(
      (match) => match.url === variant.url && match.label === variant.label,
    );

    return { ...variant, headers: source?.headers };
  });
}
