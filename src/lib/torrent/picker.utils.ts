import {
  ALWAYS_LURE_EXTENSIONS,
  DANGER_EXTENSIONS,
  JUNK_EXTENSIONS,
  MEDIA_EXTENSIONS,
  SAMPLE_DIRECTORY_PATTERN,
  SAMPLE_FILE_PATTERN,
  SIDECAR_EXTENSIONS,
} from "@/config/torrent/picker.config";
import type {
  PickerFileCandidate,
  PickerFileInsight,
  PickerFileReason,
  PickerFileRisk,
  PickerSafetyReport,
} from "@/types/torrent/picker";
import type { TorrentInfo } from "@/types/torrent/torrent";

export function isDownloadBlocked(
  pending: boolean,
  saveDir: string,
  selectedCount: number,
  duplicate: TorrentInfo | null,
): boolean {
  return pending || selectedCount === 0 || !saveDir || duplicate !== null;
}

function basename(fileName: string): string {
  const segments = fileName.split(/[\\/]/);

  return segments[segments.length - 1] ?? fileName;
}

function extensionParts(fileName: string): string[] {
  const base = basename(fileName).toLowerCase();
  const parts = base.split(".");
  const extensions = parts.slice(1).filter((part) => part.length > 0);

  return extensions;
}

function extensionOf(fileName: string): string {
  const parts = extensionParts(fileName);

  return parts[parts.length - 1] ?? "";
}

function isMediaExtension(ext: string): boolean {
  return MEDIA_EXTENSIONS.has(ext);
}

function isDisguisedExecutable(extensions: readonly string[]): boolean {
  if (extensions.length < 2) return false;

  return extensions
    .slice(0, -1)
    .some((ext) => isMediaExtension(ext) || SIDECAR_EXTENSIONS.has(ext));
}

function classifyFile(name: string): { risk: PickerFileRisk; reason: PickerFileReason } | null {
  const extensions = extensionParts(name);
  const ext = extensions[extensions.length - 1] ?? "";
  const base = basename(name).toLowerCase();

  if (isDisguisedExecutable(extensions) && DANGER_EXTENSIONS.has(ext)) {
    return { risk: "danger", reason: "doubleExtension" };
  }

  if (ALWAYS_LURE_EXTENSIONS.has(ext)) {
    return { risk: "danger", reason: ext === "lnk" ? "shortcut" : "executable" };
  }

  if (DANGER_EXTENSIONS.has(ext)) {
    return { risk: "danger", reason: "executable" };
  }

  if (SAMPLE_DIRECTORY_PATTERN.test(name)) {
    const reason = /screens?|screenshots?|proof/i.test(name) ? "screens" : "sample";

    return { risk: "sample", reason };
  }

  if (JUNK_EXTENSIONS.has(ext)) {
    return { risk: "junk", reason: "junk" };
  }

  if (isMediaExtension(ext) && SAMPLE_FILE_PATTERN.test(base)) {
    return { risk: "sample", reason: "sample" };
  }

  return null;
}

export function analyzePickerSafety(files: readonly PickerFileCandidate[]): PickerSafetyReport {
  const flagged: PickerFileInsight[] = [];
  const dangerIndices: number[] = [];
  const junkIndices: number[] = [];
  const sampleIndices: number[] = [];

  for (const file of files) {
    const classified = classifyFile(file.name);

    if (!classified) continue;
    flagged.push({ index: file.index, risk: classified.risk, reason: classified.reason });

    if (classified.risk === "danger") dangerIndices.push(file.index);
    else if (classified.risk === "junk") junkIndices.push(file.index);
    else sampleIndices.push(file.index);
  }

  const flaggedIndices = new Set(flagged.map((entry) => entry.index));
  let mainVideoIndex: number | null = null;
  let mainVideoSize = -1;

  for (const file of files) {
    if (flaggedIndices.has(file.index)) continue;
    if (!isMediaExtension(extensionOf(file.name))) continue;

    if (file.size > mainVideoSize) {
      mainVideoSize = file.size;
      mainVideoIndex = file.index;
    }
  }

  const recommendedIndices = files
    .filter((file) => !flaggedIndices.has(file.index))
    .map((file) => file.index);

  return {
    flagged,
    dangerIndices,
    junkIndices,
    sampleIndices,
    recommendedIndices,
    mainVideoIndex,
  };
}

export function recommendedSelection(files: readonly PickerFileCandidate[]): number[] {
  return analyzePickerSafety(files).recommendedIndices;
}
