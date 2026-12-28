import { attemptSync } from "@hullperse/hp_utils/attempt";
import { isError, isObject, isString, readProperty } from "@hullperse/hp_utils/is";
import type { IpcErrorEnvelope } from "@/types/core/ipc";

export class IpcError extends Error {
  readonly code: string | null;

  constructor(code: string | null, message: string) {
    super(message);
    this.name = "IpcError";
    this.code = code;
  }
}

function isEnvelope(value: unknown): value is IpcErrorEnvelope {
  if (!isObject(value)) return false;
  const code = readProperty(value, "code", isString);
  const message = readProperty(value, "message", isString);

  return code !== undefined && message !== undefined;
}

function parseEnvelopeString(value: string): IpcErrorEnvelope | null {
  const trimmed = value.trim();

  if (!trimmed.startsWith("{")) return null;
  const [parsed] = attemptSync((): unknown => JSON.parse(trimmed));

  return isEnvelope(parsed) ? parsed : null;
}

export function normalizeIpcError(error: unknown): IpcError {
  if (error instanceof IpcError) return error;

  if (isEnvelope(error)) return new IpcError(error.code, error.message);

  if (isString(error)) {
    const envelope = parseEnvelopeString(error);

    return envelope ? new IpcError(envelope.code, envelope.message) : new IpcError(null, error);
  }

  if (isError(error)) return new IpcError(null, error.message);

  return new IpcError(null, String(error));
}

export function ipcErrorCode(error: unknown): string | null {
  if (error instanceof IpcError) return error.code;

  if (isString(error)) return parseEnvelopeString(error)?.code ?? null;

  return readProperty(error, "code", isString) ?? null;
}
