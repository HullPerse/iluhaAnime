import { listen } from "@tauri-apps/api/event";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";
import type { ZodMiniType } from "zod/mini";
import { assertSchema } from "@/lib/core/system/invoke.utils";
import { attemptSync } from "@hullperse/hp_utils/attempt";
import {
  OpenRequestSchema,
  PlaySnapSchema,
  PlaybackTracksSchema,
  PlayChaptersSchema,
  PlaybackEventSchema,
} from "@/schemas/player.schema";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { createDispatch } from "@hullperse/hp_utils/match";
import { setPlaybackChapters, setPlaybackSnapshot, setPlaybackTracks } from "@/store/player.store";
import type { DroppedFramesData, PlaybackEvent } from "@/types/player/video.player";
import type { PlayerEventHandlers } from "@/types/core/events";

let resolveEventsReady: (() => void) | null = null;
const eventsReady = new Promise<void>((resolve) => {
  resolveEventsReady = resolve;
});

export function whenPlayerEventsReady(): Promise<void> {
  return eventsReady;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseDroppedFrames(data: unknown): DroppedFramesData | undefined {
  if (!isRecord(data)) return undefined;
  const drops = toFiniteNumber(data.drops);
  const expectedFrames = toFiniteNumber(data.expectedFrames);
  const ratio = toFiniteNumber(data.ratio);
  const fps = toFiniteNumber(data.fps);

  const condition =
    drops === undefined || expectedFrames === undefined || ratio === undefined || fps === undefined;

  if (condition) {
    return undefined;
  }

  return { drops, expectedFrames, ratio, fps };
}

const dispatchPlaybackEvent = createDispatch<
  [payload: PlaybackEvent, handlers: PlayerEventHandlers],
  void,
  PlaybackEvent["kind"]
>()
  .cases({
    "file-loaded": (_payload, handlers) => {
      handlers.onFileLoaded?.();
    },
    "end-file": (payload, handlers) => {
      handlers.onEndFile?.(payload.reason ?? "", payload.path);
    },
    idle: (_payload, handlers) => {
      handlers.onIdle?.();
    },
    "playback-restart": (payload, handlers) => {
      handlers.onPlaybackRestart?.(payload.path ?? "");
    },
    shutdown: (_payload, handlers) => {
      handlers.onShutdown?.();
    },
    error: (_payload, handlers) => {
      handlers.onError?.();
    },
    "dropped-frames": (payload, handlers) => {
      const data = parseDroppedFrames(payload.data);

      if (data) handlers.onDroppedFrames?.(data);
    },
    "audio-reconfig": () => undefined,
    seek: () => undefined,
    "video-reconfig": () => undefined,
  })
  .exhaustive();

export function usePlayerEvents(handlers: PlayerEventHandlers): void {
  const handlersRef = useRef<PlayerEventHandlers>(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    let disposed = false;
    const subscribe = <T>(
      name: string,
      schema: ZodMiniType<T>,
      receive: (value: T) => void,
    ): Promise<UnlistenFn> =>
      listen<unknown>(name, (event) => {
        if (disposed) return;
        const [value, failure] = attemptSync(() => assertSchema(event.payload, schema));

        if (failure) {
          reportBackgroundError(`player-events.${name}`, failure);

          return;
        }

        receive(value);
      }).catch((error: unknown) => {
        reportBackgroundError(`player-events.${name}`, error);

        return () => {};
      });
    const markReady = () => {
      resolveEventsReady?.();
      resolveEventsReady = null;
    };

    const subscriptions: Promise<UnlistenFn>[] = [
      subscribe("player-state", PlaySnapSchema, setPlaybackSnapshot),
      subscribe("player-tracks", PlaybackTracksSchema, setPlaybackTracks),
      subscribe("player-chapters", PlayChaptersSchema, setPlaybackChapters),
      subscribe("player-open-request", OpenRequestSchema, (request) =>
        handlersRef.current.onOpenRequest?.(request),
      ),
      subscribe("player-event", PlaybackEventSchema, (payload) => {
        dispatchPlaybackEvent(payload.kind, payload, handlersRef.current);
      }),
    ];

    Promise.all(subscriptions)
      .finally(markReady)
      .catch((error: unknown) => reportBackgroundError("player-events.ready", error));

    return () => {
      disposed = true;

      for (const subscription of subscriptions) {
        subscription
          .then((unlisten) => unlisten())
          .catch((error) => reportBackgroundError("player-events.listen", error));
      }
    };
  }, []);
}
