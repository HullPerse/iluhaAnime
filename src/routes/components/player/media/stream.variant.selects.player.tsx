import { useCallback, useEffect, useRef, useState } from "react";

import TrackDropdown from "@/routes/components/player/media/dropdown.tracks";
import { useI18n } from "@/hooks/i18n.hook";
import { variantOptions } from "@/lib/player/stream.variant.utils";
import { buildVariantId, variantOf } from "@/lib/player/stream.helpers.utils";
import { loadSources } from "@/lib/core/player/session.cache.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { pickSource } from "@/lib/search/sources.utils";
import { playbackProxyUrl } from "@/lib/player/stream.proxy.utils";
import { warmStreamUrl } from "@/lib/player/stream.warm.utils";
import { getStreamProxyUrl } from "@/store/settings.store";
import type { StreamSourceId, StreamVariant } from "@/types/player/stream";
import type { StreamOpen } from "@/types/player/video.player";
import type { PlayerStream } from "@/types/player/player.stream";

export function StreamVariantSelects({
  session,
  voices,
  subtitles,
  disabled,
  switchVariant,
}: {
  session: StreamOpen;
  voices: StreamVariant[];
  subtitles: StreamVariant[];
  disabled: boolean;
  switchVariant: PlayerStream["switchVariant"];
}) {
  const { t } = useI18n();
  const [pending, setPending] = useState<string | null>(null);
  const lastVariantRef = useRef<string>(session.variantId);

  useEffect(() => {
    if (lastVariantRef.current === session.variantId) return;
    lastVariantRef.current = session.variantId;
    setPending(null);
  }, [session.variantId]);

  const activeId = pending ?? session.variantId;
  const activeVoice = variantOf(voices, activeId);
  const activeSubtitle = variantOf(subtitles, activeId);

  const prefetch = useCallback<(rows: StreamVariant[], id: string) => void>(
    (rows: StreamVariant[], id: string) => {
      if (disabled || id === activeId) return;

      const variant = variantOf(rows, id);

      if (!variant) return;
      const variantId = buildVariantId(variant);
      ignore(
        attempt(loadSources(session.episodeId, variantId, session.sourceId as StreamSourceId)).then(
          ([sources]) => {
            if (!sources) return undefined;
            const source = pickSource(sources, session.quality);

            if (!source) return undefined;

            return warmStreamUrl(
              source.url,
              source.headers,
              playbackProxyUrl(
                source.variantId || variantId,
                getStreamProxyUrl(session.sourceId as StreamSourceId),
                source.url,
              ),
            );
          },
        ),
      );
    },
    [disabled, activeId, session],
  );

  const pick = useCallback<(variant: StreamVariant) => Promise<void>>(
    async (variant: StreamVariant) => {
      const id = buildVariantId(variant);

      if (id === session.variantId) return;
      setPending(id);
      const opened = await switchVariant(variant);

      if (!opened) setPending(null);
    },
    [session, setPending, switchVariant],
  );

  const handlePrefetch = useCallback<(id: string) => void>(
    (id) => prefetch(voices, id),
    [prefetch, voices],
  );
  const handleSelect = useCallback<(id: string) => void>(
    (id) => {
      const variant = variantOf(voices, id);

      if (variant) ignore(pick(variant));
    },
    [voices, pick],
  );
  const handleOptionHover = useCallback<(id: string) => void>(
    (id) => prefetch(subtitles, id),
    [prefetch, subtitles],
  );

  return (
    <>
      <TrackDropdown
        label={t("player.stream.voice")}
        options={variantOptions(voices)}
        value={activeVoice ? buildVariantId(activeVoice) : null}
        noneLabel={t("player.media.tracks.none")}
        disabled={disabled}
        onOptionHover={handlePrefetch}
        onSelect={handleSelect}
      />
      <TrackDropdown
        label={t("player.media.tracks.subs.short")}
        options={variantOptions(subtitles)}
        value={activeSubtitle ? buildVariantId(activeSubtitle) : null}
        noneLabel={t("player.media.tracks.none")}
        disabled={disabled}
        onOptionHover={handleOptionHover}
        onSelect={(id) => {
          const variant = variantOf(subtitles, id);

          if (variant) ignore(pick(variant));
        }}
      />
    </>
  );
}
