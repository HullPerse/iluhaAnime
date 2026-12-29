import * as z from "zod/mini";

const StatusSchema = z.looseObject({
  source: z.string(),
  state: z.enum(["closed", "open", "half_open"]),
  blocked: z.boolean(),
  consecutiveFailures: z.number(),
  retryAfterMs: z.nullable(z.number()),
  lastErrorClass: z.nullable(z.enum(["blocked", "auth", "permanent", "transient", "network"])),
  lastError: z.nullable(z.string()),
  lastSuccessAgeMs: z.nullable(z.number()),
});

export const StatusListSchema = z.compile(z.array(StatusSchema));
export const StatusReadSchema = z.compile(StatusSchema);
