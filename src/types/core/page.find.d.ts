export interface PageFindMatch {
  node: Text;
  start: number;
  end: number;
}

export interface PageFindCollection {
  matches: PageFindMatch[];
  truncated: boolean;
}

export interface PageFindOptions {
  root?: ParentNode;
  maxNodes?: number;
  maxMatches?: number;
  caseSensitive?: boolean;
  wholeWords?: boolean;
}

export interface FoldedText {
  text: string;
  map: number[];
}

export interface HighlightRegistryLike {
  set: (name: string, highlight: unknown) => void;
  delete: (name: string) => boolean;
}

export type HighlightCtor = new (...ranges: Range[]) => unknown;
