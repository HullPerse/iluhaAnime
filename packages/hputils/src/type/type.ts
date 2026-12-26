import type { AssertNever } from "../types/core/types.d.ts";

/** Fails at runtime when a switch missed a case. */
export function assertNever(value: AssertNever): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}
