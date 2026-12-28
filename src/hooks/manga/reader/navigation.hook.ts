import type { Location } from "@/types/manga/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MangaChapter } from "@/api/manga.api";
import type { NovelPosition } from "@/types/manga/novel";
import { mangaAutoRunning } from "@/store/manga.store";

export function useReaderNavigation() {
  const [location, setLocation] = useState<Location | null>(null);
  const journal = useRef<Location[]>([]);
  const index = useRef<number>(-1);
  const [token, setToken] = useState<number>(0);
  useEffect(() => () => mangaAutoRunning.set(false), []);

  const show = useCallback<(next: Location) => void>((next: Location) => {
    setLocation({ ...next });
    setToken((value) => value + 1);
  }, []);

  const visit = useCallback<
    (chapter: MangaChapter | null, page?: number, anchor?: NovelPosition) => void
  >(
    (chapter: MangaChapter | null, page?: number, anchor?: NovelPosition) => {
      if (!chapter) {
        mangaAutoRunning.set(false);
        journal.current = [];
        index.current = -1;
        setLocation(null);

        return;
      }

      const next = { chapter, page, anchor };
      journal.current = [...journal.current.slice(0, index.current + 1), next].slice(-200);
      index.current = journal.current.length - 1;
      show(next);
    },
    [show],
  );

  return {
    chapter: location?.chapter ?? null,
    page: location?.page,
    anchor: location?.anchor,
    token,
    visit,
    position(page: number) {
      const current = journal.current[index.current];

      if (current) current.page = page;
    },
    positionAnchor(anchor: NovelPosition) {
      const current = journal.current[index.current];

      if (current) current.anchor = anchor;
    },
    move(delta: number) {
      const target = index.current + delta;
      const next = journal.current[target];

      if (!next) return;
      index.current = target;
      show(next);
    },
  };
}
