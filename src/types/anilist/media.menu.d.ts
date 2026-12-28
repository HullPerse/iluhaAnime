import type { AniMedia, AniListEntry } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { SaveAnilistEntryInput } from "@/types/api/anilist";
import type { TFunc } from "@/types/core/i18n";

export type MenuMedia = Pick<AniMedia, "id" | "title"> &
  Partial<Pick<AniMedia, "media_type" | "episodes" | "chapters" | "volumes">>;

export type MenuEntryChange = Partial<
  Pick<SaveAnilistEntryInput, "status" | "progress" | "progressVolumes" | "score" | "customLists">
>;
export type MenuChange =
  | { kind: "save"; patch: MenuEntryChange }
  | { kind: "delete" }
  | { kind: "favourite" };
export type MenuEditor = "progress" | "progressVolumes" | "score";

export interface MenuEntriesContext {
  media: MenuMedia;
  manga: boolean;
  entry?: AniListEntry;
  format: AnilistScoreFormat;
  total: number | null;
  disabled: boolean;
  loggedIn: boolean;
  favourite: boolean;
  favouriteKnown: boolean;
  customLists: string[];
  onOpen?: () => void;
  save: (patch: MenuEntryChange) => void;
  edit: (field: MenuEditor) => void;
  toggleFavourite: () => void;
  confirmDelete: () => void;
  t: TFunc;
}
