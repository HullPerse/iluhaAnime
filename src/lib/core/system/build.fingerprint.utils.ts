import type { FingerprintEntry, FingerprintDiff } from "@/types/core/build.fingerprint";

const FNV_OFFSET = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;

function mixByte(hash: number, byte: number): number {
  return Math.imul(hash ^ (byte & 0xff), FNV_PRIME) >>> 0;
}

function mixNumber(hash: number, value: number): number {
  let next = hash;

  for (let shift = 0; shift < 32; shift += 8) {
    next = mixByte(next, value >>> shift);
  }

  return next;
}

function hex8(value: number): string {
  return value.toString(16).padStart(8, "0");
}

/** Fingerprints input paths, sizes and modification times for incremental builds. */
export function fingerprintEntries(entries: readonly FingerprintEntry[]): string {
  const sorted = [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  let paths = FNV_OFFSET;
  let stats = FNV_OFFSET;

  for (const entry of sorted) {
    for (const character of entry.path) {
      const code = character.codePointAt(0) ?? 0;
      paths = mixByte(paths, code & 0xff);
      paths = mixByte(paths, code >>> 8);
    }

    paths = mixByte(paths, 0);
    stats = mixNumber(stats, entry.size);
    stats = mixNumber(stats, Math.round(entry.modifiedMs));
  }

  return `${hex8(paths)}${hex8(stats)}${sorted.length.toString(16)}`;
}

export function diffFingerprints(
  previous: readonly FingerprintEntry[],
  next: readonly FingerprintEntry[],
): FingerprintDiff {
  const before = new Map(previous.map((entry) => [entry.path, entry]));
  const added: string[] = [];
  const changed: string[] = [];

  for (const entry of next) {
    const old = before.get(entry.path);

    if (!old) {
      added.push(entry.path);
      continue;
    }

    const condition =
      old.size !== entry.size || Math.round(old.modifiedMs) !== Math.round(entry.modifiedMs);

    if (condition) {
      changed.push(entry.path);
    }

    before.delete(entry.path);
  }

  return { added, changed, removed: [...before.keys()] };
}

export function isFingerprintCurrent(
  stored: { fingerprint: string } | null | undefined,
  entries: readonly FingerprintEntry[],
): boolean {
  return (
    stored !== null && stored !== undefined && stored.fingerprint === fingerprintEntries(entries)
  );
}
