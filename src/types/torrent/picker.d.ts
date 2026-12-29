export type PickerFileReason =
  | "executable"
  | "shortcut"
  | "doubleExtension"
  | "junk"
  | "sample"
  | "screens";

export type PickerFileRisk = "safe" | "junk" | "sample" | "danger";

export interface PickerFileInsight {
  index: number;
  risk: PickerFileRisk;
  reason: PickerFileReason;
}

export interface PickerSafetyReport {
  flagged: PickerFileInsight[];
  dangerIndices: number[];
  junkIndices: number[];
  sampleIndices: number[];
  recommendedIndices: number[];
  mainVideoIndex: number | null;
}

export interface PickerFileCandidate {
  index: number;
  name: string;
  size: number;
}
