import type * as z from "zod/mini";

import type { novelNodeKind, novelPositionSchema } from "@/schemas/manga.schema";
import type { SettingsDefaults } from "@/types/ui/settings";

export interface NovelImageActions {
  openSource: () => void;
  refreshManifest: () => Promise<unknown>;
}
export type NovelPreferences = SettingsDefaults["novelReader"];

export interface NovelNode {
  kind: z.infer<typeof novelNodeKind>;
  text?: string | undefined;
  image?: number | undefined;
  image_url?: string | undefined;
  children?: NovelNode[] | undefined;
}

export type NovelPosition = NonNullable<z.infer<typeof novelPositionSchema>>;
