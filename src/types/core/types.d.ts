import type { Brand } from "@hullperse/hp_utils/types";

export type {
  Prettify,
  DeepPartial,
  DeepReadonly,
  Mutable,
  Brand,
  Opaque,
  AssertNever,
  Exact,
  XOR,
  AtLeastOne,
  ExactlyOne,
  NonEmptyArray,
  EventMap,
  MutableArray,
  ArrayElement,
} from "@hullperse/hp_utils/types";

export type SortDirection = "asc" | "desc";

export type AniListId = Brand<number, "AniListId">;

export type TorrentHash = Brand<string, "TorrentHash">;

export type MagnetLink = Brand<string, "MagnetLink">;

export type FilePath = Brand<string, "FilePath">;
