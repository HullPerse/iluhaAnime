import {
  isArray,
  isBoolean,
  isFunction,
  isNumber,
  isObject,
  isString,
} from "@hullperse/hp_utils/is";
import type { ReproFrontendInput } from "@/types/core/repro";

const REPRO_REDACTED = "[redacted]";
const REPRO_TRUNCATED = "[truncated]";
const REPRO_MAX_STRING = 500;
const REPRO_MAX_ARRAY = 200;
const REPRO_MAX_DEPTH = 8;

const SECRET_KEY_PARTS = [
  "token",
  "secret",
  "password",
  "passwd",
  "apikey",
  "api_key",
  "auth",
  "cookie",
  "credential",
  "privatekey",
  "private_key",
];

export function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();

  return SECRET_KEY_PARTS.some((part) => lower.includes(part));
}

export function redactProxyUrl(value: string): string {
  return value.replace(/^([^:/?#]+:\/\/)[^/@]+@/, "$1***@");
}

export function sanitizeReproValue(value: unknown, depth = 0): unknown {
  if (depth > REPRO_MAX_DEPTH) return REPRO_TRUNCATED;

  if (isString(value)) {
    return value.length > REPRO_MAX_STRING
      ? `${value.slice(0, REPRO_MAX_STRING)}${REPRO_TRUNCATED}`
      : value;
  }

  if (isNumber(value) || isBoolean(value) || value === null) return value;

  if (typeof value === "bigint") return value.toString();

  if (value === undefined || isFunction(value) || typeof value === "symbol") {
    return undefined;
  }

  if (isArray(value)) {
    return value.slice(0, REPRO_MAX_ARRAY).map((item) => sanitizeReproValue(item, depth + 1));
  }

  if (value instanceof Date) return value.toISOString();

  if (isObject(value)) {
    const out: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      if (isSecretKey(key)) {
        out[key] = REPRO_REDACTED;
      } else if (key.toLowerCase().includes("proxy") && isString(item)) {
        out[key] = redactProxyUrl(item);
      } else {
        out[key] = sanitizeReproValue(item, depth + 1);
      }
    }

    return out;
  }

  return REPRO_TRUNCATED;
}

export function buildReproFrontend(input: ReproFrontendInput): string {
  return JSON.stringify({
    counts: input.counts,
    generatedAt: new Date().toISOString(),
    settings: sanitizeReproValue(input.settings),
    version: input.version,
  });
}
