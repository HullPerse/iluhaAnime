import { removeMangaCopy, saveMangaCopy, setMangaFavourite } from "@/api/manga.api";
import type { MangaHit } from "@/types/manga/api";
import type { LibraryChange } from "@/types/manga/library";
import type { MangaSource } from "@/types/manga/source";

export async function applyLibraryChange(
  action: LibraryChange,
  copy: { source: MangaSource; hit: MangaHit; unread: number },
  itemId: string | undefined,
) {
  if (action.kind === "favourite") {
    await setMangaFavourite(action.id, action.favourite);

    return null;
  }

  if (!action.status) {
    if (itemId) await removeMangaCopy(itemId);

    return null;
  }

  return saveMangaCopy({
    ...copy,
    status: action.status,
    allowDuplicate: action.allowDuplicate ?? false,
  });
}
