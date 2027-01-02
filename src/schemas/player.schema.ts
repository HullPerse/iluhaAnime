import * as z from "zod/mini";
import { SectionRangesSchema } from "@/schemas/stream.schema";

export const PlayerInstIdSchema = z.compile(
  z.number().check(z.int(), z.positive(), z.maximum(Number.MAX_SAFE_INTEGER)),
);

const PreparationTime = z.nullable(z.number().check(z.minimum(0)));
const DriverIdentifier = z.nullable(z.string().check(z.maxLength(128), z.regex(/^[\w.:+ ()-]+$/)));
export const PlayerDiagSchema = z.compile(
  z.object({
    active: z.boolean(),
    preparation: z.enum(["starting", "ready", "failed", "closed"]),
    startup: z.object({
      windowCreatedAtMs: PreparationTime,
      nativeReadyAtMs: PreparationTime,
      frontendReadyAtMs: PreparationTime,
    }),
    decoder: DriverIdentifier,
    hwdec: DriverIdentifier,
    videoOutput: DriverIdentifier,
    gpuContext: DriverIdentifier,
    audioOutput: DriverIdentifier,
  }),
);

export const PlaylistEntrySchema = z.compile(
  z.array(z.object({ index: z.number(), filename: z.string(), title: z.string() })),
);
export const VideoCardInfoSchema = z.compile(
  z.object({ path: z.string(), duration: z.number(), size: z.number() }),
);
export const WatchStateSchema = z.compile(
  z.nullable(
    z.looseObject({
      position: z.number(),
      duration: z.number(),
      audioDelay: z.optional(z.number()),
      subDelay: z.optional(z.number()),
      updatedAt: z.number(),
    }),
  ),
);
const StreamOpenValue = z.looseObject({
  sourceId: z.string(),
  sourceName: z.string(),
  mediaId: z.string(),
  mediaTitle: z.string(),
  episodeId: z.string(),
  episodeNumber: z.number(),
  episodeTitle: z.string(),
  watchKey: z.string(),
  headers: z.record(z.string(), z.string()),
  quality: z.string(),
  variantId: z.string(),
  mediaUrl: z.string(),
  sources: z.array(
    z.looseObject({
      url: z.string(),
      type: z.string(),
      quality: z.string(),
      label: z.string(),
      hlsBitrate: z.optional(z.nullable(z.number())),
      headers: z.optional(z.record(z.string(), z.string())),
      providerSections: z.optional(SectionRangesSchema),
    }),
  ),
  audioLanguage: z.optional(z.nullable(z.string())),
  hlsBitrate: z.optional(z.nullable(z.number())),
  slug: z.optional(z.string()),
  cover: z.optional(z.string()),
  anilistId: z.optional(z.nullable(z.number())),
  resume: z.optional(z.number()),
  proxyUrl: z.optional(z.nullable(z.string())),
  paused: z.optional(z.boolean()),
  variants: z.optional(
    z.array(
      z.looseObject({
        id: z.string(),
        name: z.string(),
        player: z.string(),
        separateStream: z.boolean(),
        sourceUrl: z.string(),
        language: z.optional(
          z.pipe(
            z.nullable(z.string()),
            z.transform((value) => value ?? undefined),
          ),
        ),
      }),
    ),
  ),
});
export const OpenRequestSchema = z.compile(
  z.looseObject({
    files: z.array(z.string()),
    requestId: z.optional(z.number()),
    resume: z.optional(z.number()),
    startIndex: z.optional(z.number()),
    stream: z.optional(z.nullable(StreamOpenValue)),
    watch: z.optional(
      z.nullable(
        z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("folder"), root: z.string(), anchor: z.string() }),
          z.object({
            kind: z.literal("torrent"),
            torrentId: z.number(),
            saveDir: z.string(),
            anchor: z.string(),
          }),
        ]),
      ),
    ),
    initialWatch: z.optional(WatchStateSchema),
  }),
);
export const PendingOpenSchema = z.compile(z.nullable(OpenRequestSchema));
export const PlaySnapSchema = z.compile(
  z.looseObject({
    mediaTitle: z.optional(z.string()),
    icyTitle: z.optional(z.string()),
    seekable: z.optional(z.boolean()),
    network: z.optional(z.boolean()),
    timePos: z.number(),
    duration: z.number(),
    pause: z.boolean(),
    eofReached: z.boolean(),
    speed: z.number(),
    volume: z.number(),
    muted: z.boolean(),
    playlistIndex: z.number(),
    playlistCount: z.number(),
    path: z.string(),
    fpsRender: z.optional(z.number()),
    fpsVideo: z.optional(z.number()),
    dropCount: z.optional(z.number()),
    cacheDuration: z.optional(z.number()),
    cacheBufferingState: z.optional(z.number()),
    cacheSpeed: z.optional(z.number()),
    cacheBytes: z.optional(z.number()),
    cacheStart: z.optional(z.number()),
    cacheEnd: z.optional(z.number()),
    cacheIdle: z.optional(z.boolean()),
    pausedForCache: z.optional(z.boolean()),
    seeking: z.optional(z.boolean()),
    seekableRanges: z.optional(z.array(z.object({ start: z.number(), end: z.number() }))),
    hwdecCurrent: z.optional(z.string()),
    videoWidth: z.optional(z.number()),
    videoHeight: z.optional(z.number()),
  }),
);
export const PlaybackTracksSchema = z.compile(
  z.array(
    z.looseObject({
      id: z.number(),
      type: z.enum(["video", "audio", "sub"]),
      title: z.optional(z.string()),
      lang: z.optional(z.string()),
      codec: z.optional(z.string()),
      selected: z.optional(z.boolean()),
      external: z.optional(z.boolean()),
      default: z.optional(z.boolean()),
      forced: z.optional(z.boolean()),
      "external-filename": z.optional(z.string()),
    }),
  ),
);
export const PlayChaptersSchema = z.compile(
  z.array(z.looseObject({ title: z.string(), time: z.number(), end: z.optional(z.number()) })),
);
export const PlaybackEventSchema = z.compile(
  z.looseObject({
    kind: z.enum([
      "file-loaded",
      "end-file",
      "idle",
      "shutdown",
      "seek",
      "playback-restart",
      "error",
      "video-reconfig",
      "audio-reconfig",
      "dropped-frames",
    ]),
    path: z.optional(z.string()),
    reason: z.optional(z.string()),
    data: z.optional(z.unknown()),
  }),
);
export const SavedFrameSchema = z.compile(z.object({ path: z.string() }));
export const MpvDoubleSchema = z.compile(z.nullable(z.number()));
export const MpvFlagSchema = z.compile(z.nullable(z.boolean()));
export const MpvInt64Schema = z.compile(z.nullable(z.number()));
export const MpvStringSchema = z.compile(z.nullable(z.string()));

export const AudioDeviceListSchema = z.array(
  z.object({ name: z.string(), description: z.string() }),
);
