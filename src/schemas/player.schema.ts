import * as z from "zod/mini";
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
export const AudioDeviceListSchema = z.array(
  z.object({ name: z.string(), description: z.string() }),
);
