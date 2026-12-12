import { attemptSync } from "@hullperse/hp_utils/attempt";

import { mangaCatalogLinkSchema } from "@/schemas/mangaCatalog.schema";
import type { MangaCatalogLocation } from "@/types/manga/catalog";

const PREFIX = "iluhaanime://manga/catalog?state=";
const MAX_LINK_LENGTH = 8192;

export function buildMangaCatalogLink(location: MangaCatalogLocation): string | null {
  const validated = mangaCatalogLinkSchema.safeParse(location);

  if (!validated.success) return null;
  const link = PREFIX + encodeURIComponent(JSON.stringify(validated.data));

  return link.length <= MAX_LINK_LENGTH ? link : null;
}

export function parseMangaCatalogLink(raw: string): MangaCatalogLocation | null {
  const link = raw.trim();

  if (link.length > MAX_LINK_LENGTH || !link.startsWith(PREFIX)) return null;
  const [json, error] = attemptSync((): unknown =>
    JSON.parse(decodeURIComponent(link.slice(PREFIX.length)))
  );

  if (error !== null) return null;
  const parsed = mangaCatalogLinkSchema.safeParse(json);

  return parsed.success ? parsed.data : null;
}
