import { useCallback, useEffect, useRef, useState } from "react";

import { useStreamOperation } from "@/hooks/player/stream.operation.hook";
import { createInterval } from "@hullperse/hp_utils/interval";
import { tr } from "@/lib/locale/i18n.utils";
import { useCell } from "@hullperse/hp_utils/react";
import {
  buildVariantId,
  defaultAudioLanguage,
  isSubtitleVariant,
} from "@/lib/player/stream.helpers.utils";
import { preferNativeVariants } from "@/lib/player/stream.prefs.utils";
import { rememberStreamPrefs as rememberPrefs } from "@/lib/player/stream.preferences.utils";
import { loadEpisodes, loadPlayers, loadSources } from "@/lib/core/player/session.cache.utils";
import { pickSource, toVariantSources, variantSource } from "@/lib/search/sources.utils";
import { playbackProxyUrl } from "@/lib/player/stream.proxy.utils";
import { lowerQualityLabel } from "@/lib/player/stream.quality.utils";
import { resolveEpisodeStream, resolveNextStream } from "@/lib/player/player.stream.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { addNotification } from "@/store/notification.store";
import { playerAtoms, playbackAtoms, streamSession } from "@/store/player.store";
import { getStreamProxyUrl, settingsAtoms } from "@/store/settings.store";
import { DEFAULT_STREAM_SOURCE } from "@/config/player/stream.sources.config";
import type { StreamSourceId, StreamVariant, StreamingEpisode } from "@/types/player/stream";
import type { StreamTransSrc, TransitionIntent } from "@/types/player/transition";
import type { StreamOpen } from "@/types/player/video.player";
import type { EpisodeResolver, PlayerStream, PlayerStreamNext } from "@/types/player/player.stream";

function currentPosition(): number {
  const current = streamSession.get();

  if (current && playbackAtoms.path.get() !== current.mediaUrl) return current.resume ?? 0;

  return playbackAtoms.timePos.get();
}

function fallbackQuality(): string {
  return settingsAtoms.streamDefaultQuality.get();
}

const AUTO_QUALITY_STALL_MS = 12_000;
const AUTO_QUALITY_CHECK_MS = 1_000;

function logicalStreamKey(session: StreamOpen): string {
  return `${session.sourceId}:${session.mediaId}:${session.episodeId}:${session.variantId}`;
}

export function usePlayerStream(): PlayerStream {
  const {
    session,
    variants,
    variantsLoading,
    variantsFailed,
    switching,
    switchingRef,
    manualQualityRef,
    autoQualityRef,
    stalledSinceRef,
    stallKey,
    lastStallKeyRef,
    reloadVariants,
    runSwitch,
    applyQuality,
    switchQuality,
  } = useLogicPart1();

  const switchVariant = useCallback<(variant: StreamVariant) => Promise<boolean>>(
    async (variant: StreamVariant) => {
      const current = streamSession.get();

      if (!current) return false;
      const variantId = buildVariantId(variant);

      if (variantId === current.variantId) return false;
      const opened = await runSwitch(async () => {
        const sources = await loadSources(
          current.episodeId,
          variantId,
          current.sourceId as StreamSourceId,
        );
        const source = pickSource(sources, current.quality || fallbackQuality());

        if (!source) throw new Error("this voice-over has no playable sources");
        const nextVariantId = source.variantId || variantId;

        return {
          ...current,
          variantId: nextVariantId,
          proxyUrl: playbackProxyUrl(
            nextVariantId,
            getStreamProxyUrl(current.sourceId as StreamSourceId),
          ),
          quality: source.label,
          mediaUrl: source.url,
          headers: source.headers,
          audioLanguage: defaultAudioLanguage(source),
          hlsBitrate: source.hlsBitrate ?? null,
          sources: toVariantSources(sources),
          subtitles: source.subtitles,
          resume: currentPosition(),
          paused: playbackAtoms.paused.get(),
        };
      });

      if (!opened) return false;
      const after = streamSession.get();

      if (after?.variantId !== variantId) return false;
      const subtitle = isSubtitleVariant(variant);
      ignore(
        rememberPrefs(current, {
          ...(subtitle ? { subVariantId: variantId } : { variantId }),
          activeKind: subtitle ? "sub" : "voice",
          quality: after.quality,
          ...(after.audioLanguage ? { audioLang: after.audioLanguage } : {}),
        }),
      );

      return true;
    },
    [runSwitch],
  );

  useEffect(() => {
    if (lastStallKeyRef.current === stallKey) return;
    lastStallKeyRef.current = stallKey;
    stalledSinceRef.current = null;
  }, [stallKey, stalledSinceRef, lastStallKeyRef]);

  useEffect(() => {
    const { cancel } = createInterval(() => {
      const current = streamSession.get();

      if (!current) {
        stalledSinceRef.current = null;

        return;
      }

      const stalled =
        playbackAtoms.pausedForCache.get() === true && playbackAtoms.paused.get() !== true;

      if (!stalled || switchingRef.current) {
        stalledSinceRef.current = null;

        return;
      }

      const key = logicalStreamKey(current);

      if (manualQualityRef.current.has(key) || autoQualityRef.current.has(key)) {
        stalledSinceRef.current = null;

        return;
      }

      stalledSinceRef.current ??= Date.now();

      if (Date.now() - stalledSinceRef.current < AUTO_QUALITY_STALL_MS) return;
      const lower = lowerQualityLabel(current.sources, current.quality);
      stalledSinceRef.current = null;
      autoQualityRef.current.add(key);

      if (!lower) return;
      ignore(
        applyQuality(lower, true).then((opened) => {
          if (opened) {
            addNotification(
              tr("player.stream.quality.auto.title"),
              "info",
              tr("player.stream.quality.auto.body", { quality: lower }),
            );
          }

          return undefined;
        }),
      );
    }, AUTO_QUALITY_CHECK_MS);

    return cancel;
  }, [applyQuality, switchingRef, manualQualityRef, stalledSinceRef, autoQualityRef]);

  return {
    session,
    variants,
    variantsLoading,
    variantsFailed,
    switching,
    switchQuality,
    switchVariant,
    reloadVariants,
  };
}

export function useStreamNext({
  onLoading,
  onFailure,
  transitionRef,
}: {
  onLoading?: () => void;
  onFailure?: () => void;
  transitionRef?: { current: TransitionIntent | null };
} = {}): PlayerStreamNext {
  const [failed, setFailed] = useState<boolean>(false);
  const retryResolveRef = useRef<EpisodeResolver | null>(null);
  const lastSourceRef = useRef<StreamTransSrc>("manual");
  const handleFailure = useCallback<() => void>(() => {
    setFailed(true);
    onFailure?.();
  }, [onFailure]);
  const runOperation = useStreamOperation(handleFailure);
  const session = useCell(streamSession);
  const mediaId = session?.mediaId;
  const sourceId = (session?.sourceId ?? DEFAULT_STREAM_SOURCE) as StreamSourceId;
  const episodeNumber = session?.episodeNumber ?? null;
  const [episodes, setEpisodes] = useState<StreamingEpisode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState<boolean>(false);

  useEffect(() => {
    retryResolveRef.current = null;
    setFailed(false);
  }, [session?.watchKey]);

  useEffect(() => {
    setEpisodes([]);

    if (!mediaId) {
      setEpisodesLoading(false);

      return;
    }

    let cancelled = false;
    setEpisodesLoading(true);
    const load = async () => {
      const [loaded] = await attempt(loadEpisodes(mediaId, sourceId));

      if (cancelled) return;
      setEpisodesLoading(false);
      setEpisodes(loaded ?? []);
    };

    ignore(load());

    return () => {
      cancelled = true;
    };
  }, [mediaId, sourceId]);

  const hasNext =
    episodeNumber !== null && episodes.some((episode) => episode.number > episodeNumber);

  const open = useCallback<(resolve: EpisodeResolver, refresh?: boolean) => Promise<boolean>>(
    async (resolve: EpisodeResolver, refresh = false): Promise<boolean> => {
      retryResolveRef.current = resolve;
      setFailed(false);
      onLoading?.();
      const opened = await runOperation((current) => resolve(current, refresh));
      const next = streamSession.get();

      if (opened && next) {
        await rememberPrefs(next, { quality: next.quality });
      }

      return opened;
    },
    [onLoading, runOperation],
  );

  const goNext = useCallback<(source: StreamTransSrc) => Promise<void>>(
    async (source: StreamTransSrc) => {
      lastSourceRef.current = source;
      const paused =
        source === "manual"
          ? playbackAtoms.paused.get()
          : playerAtoms.settings.get().pauseNextEpisode;

      if (transitionRef) transitionRef.current = { paused };
      const opened = await open((current, refresh) => resolveNextStream(current, true, refresh));

      if (!opened && transitionRef) transitionRef.current = null;
    },
    [open, transitionRef],
  );

  const goTo = useCallback<(episode: StreamingEpisode) => Promise<void>>(
    async (episode: StreamingEpisode) => {
      if (episode.id === streamSession.get()?.episodeId) return;
      lastSourceRef.current = "manual";

      if (transitionRef) transitionRef.current = { paused: playbackAtoms.paused.get() };
      const opened = await open((current, refresh) =>
        resolveEpisodeStream(current, episode, true, refresh),
      );

      if (!opened && transitionRef) transitionRef.current = null;
    },
    [open, transitionRef],
  );

  const retry = useCallback<() => Promise<void>>(async () => {
    if (!retryResolveRef.current) return;
    const paused =
      lastSourceRef.current === "manual"
        ? playbackAtoms.paused.get()
        : playerAtoms.settings.get().pauseNextEpisode;

    if (transitionRef) transitionRef.current = { paused };
    const opened = await open(retryResolveRef.current, true);

    if (!opened && transitionRef) transitionRef.current = null;
  }, [open, transitionRef]);

  return { hasNext, episodes, episodesLoading, goNext, goTo, failed, retry };
}

function useLogicPart1() {
  const runOperation = useStreamOperation();
  const session = useCell(streamSession);
  const [variants, setVariants] = useState<StreamVariant[]>([]);
  const [variantsLoading, setVariantsLoading] = useState<boolean>(false);
  const [variantsFailed, setVariantsFailed] = useState<boolean>(false);
  const [switching, setSwitching] = useState<boolean>(false);
  const [variantAttempt, setVariantAttempt] = useState<number>(0);
  const switchingRef = useRef<boolean>(false);
  const manualQualityRef = useRef<Set<string>>(new Set());
  const autoQualityRef = useRef<Set<string>>(new Set());
  const stalledSinceRef = useRef<number | null>(null);

  const episodeId = session?.episodeId;
  const sourceId = (session?.sourceId ?? DEFAULT_STREAM_SOURCE) as StreamSourceId;
  const seeded = session?.variants;
  const stallKey = `${episodeId ?? ""}:${session?.variantId ?? ""}`;
  const lastStallKeyRef = useRef<string>(stallKey);

  useEffect(() => {
    if (!episodeId) {
      setVariants([]);
      setVariantsFailed(false);

      return;
    }

    const initialVariants = variantAttempt === 0 ? seeded : undefined;

    if (initialVariants && initialVariants.length > 0) {
      const preferred = preferNativeVariants(initialVariants);
      setVariants(preferred);
      setVariantsLoading(false);
      setVariantsFailed(false);

      return;
    }

    let cancelled = false;
    setVariantsLoading(true);
    setVariantsFailed(false);
    const load = async () => {
      const [result, failure] = await attempt(loadPlayers(episodeId, sourceId));

      if (cancelled) return;
      setVariantsLoading(false);

      if (failure || !result) {
        setVariantsFailed(true);

        return;
      }

      const preferred = preferNativeVariants(result);
      setVariants(preferred);
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [episodeId, seeded, sourceId, variantAttempt]);

  useEffect(() => {
    if (!episodeId || !session?.mediaId) return;
    manualQualityRef.current.clear();
    autoQualityRef.current.clear();
  }, [session?.mediaId, episodeId]);

  const reloadVariants = useCallback<() => void>(() => {
    setVariantAttempt((attempt) => attempt + 1);
  }, []);

  const runSwitch = useCallback<(build: () => Promise<StreamOpen>) => Promise<boolean>>(
    async (build: () => Promise<StreamOpen>): Promise<boolean> => {
      if (switchingRef.current) return false;
      switchingRef.current = true;
      setSwitching(true);
      const opened = await runOperation(build);
      switchingRef.current = false;
      setSwitching(false);

      return opened;
    },
    [runOperation],
  );

  const applyQuality = useCallback<(label: string, automatic: boolean) => Promise<boolean>>(
    async (label: string, automatic: boolean) => {
      const current = streamSession.get();

      if (!current || label === current.quality) return false;
      const source = variantSource(current.sources, label);

      if (!source) return false;
      const opened = await runSwitch(async () => ({
        ...current,
        quality: label,
        mediaUrl: source.url,
        hlsBitrate: source.hlsBitrate ?? null,
        resume: currentPosition(),
        paused: playbackAtoms.paused.get(),
      }));

      if (opened) {
        if (!automatic) manualQualityRef.current.add(logicalStreamKey(current));
        ignore(rememberPrefs(current, { quality: label }));
      }

      return opened;
    },
    [runSwitch],
  );

  const switchQuality = useCallback<(label: string) => Promise<boolean>>(
    (label: string) => applyQuality(label, false),
    [applyQuality],
  );

  return {
    session,
    variants,
    variantsLoading,
    variantsFailed,
    switching,
    switchingRef,
    manualQualityRef,
    autoQualityRef,
    stalledSinceRef,
    stallKey,
    lastStallKeyRef,
    reloadVariants,
    runSwitch,
    applyQuality,
    switchQuality,
  };
}
