import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { mangaHistoryKey, novelPosition, trackMangaOpen } from "@/api/manga.api";
import type { MangaChapter, MangaHit } from "@/api/manga.api";
import type { NovelPosition } from "@/types/manga/novel";

function fingerprint(node: Element): string {
  const illustration = node.querySelector<HTMLElement>("[data-novel-illustration-page]");
  const value = illustration
    ? `illustration:${illustration.dataset.novelIllustrationPage}`
    : (node.textContent?.trim().slice(0, 192) ?? "");
  let hash = 2166136261;

  for (const char of value) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619);
  }

  return (hash >>> 0).toString(16);
}

function blocks(root: HTMLElement) {
  return root.querySelectorAll<HTMLElement>("[data-novel-block]");
}

export function novelAnchor(root: HTMLElement): NovelPosition | null {
  const items = blocks(root);

  if (!items.length) return null;
  const top = root.getBoundingClientRect().top + 8;
  const maximum = root.scrollHeight - root.clientHeight;
  let lower = 0;
  let upper = items.length - 1;

  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    const item = items[middle];

    if (item && item.getBoundingClientRect().bottom <= top) lower = middle + 1;
    else upper = middle;
  }

  const block = lower;
  const node = items[block];

  if (!node) return null;
  const rect = node.getBoundingClientRect();

  return {
    block,
    fingerprint: fingerprint(node),
    offset: Math.min(1, Math.max(0, (top - rect.top) / Math.max(1, rect.height))),
    ratio: maximum > 0 ? root.scrollTop / maximum : 0,
    at: Date.now(),
  };
}

export function restoreNovelAnchor(root: HTMLElement, position: NovelPosition) {
  if (position.ratio === 0 && position.block === 0) {
    root.scrollTop = 0;

    return;
  }

  const items = blocks(root);
  const matching = items[position.block];
  const node =
    matching && fingerprint(matching) === position.fingerprint
      ? matching
      : Array.from(items).find((candidate) => fingerprint(candidate) === position.fingerprint);
  const rect = node?.getBoundingClientRect();
  root.scrollTop = rect
    ? root.scrollTop +
      rect.top -
      root.getBoundingClientRect().top +
      rect.height * position.offset -
      8
    : (root.scrollHeight - root.clientHeight) * position.ratio;
}

export function useNovelProgress({
  hit,
  chapter,
  loaded,
  viewport,
  initialAnchor,
}: {
  hit: MangaHit;
  chapter: MangaChapter;
  loaded: boolean;
  viewport: RefObject<HTMLDivElement | null>;
  initialAnchor?: NovelPosition | undefined;
}) {
  const client = useQueryClient();
  const [failed, setFailed] = useState<boolean>(false);
  const [ready, setReady] = useState<boolean>(false);
  const latest = useRef<NovelPosition | null>(null);
  const initial = useRef<NovelPosition | undefined>(initialAnchor);
  const opening = useRef<Promise<string> | null>(null);
  const itemId = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!loaded) return;
    let active = true;
    opening.current ??= trackMangaOpen({
      source: "ranobelib",
      hit,
      chapterId: chapter.id,
      chapterKey: chapter.key,
    }).then(({ id }) => {
      client
        .invalidateQueries({ queryKey: mangaHistoryKey })
        .catch((error: unknown) => reportBackgroundError("manga.novel-history", error));

      return id;
    });
    opening.current
      .then(async (id) => {
        const position = initial.current ?? (await novelPosition(id, chapter.id));

        if (!active) return undefined;

        if (position && viewport.current) {
          latest.current = position;
          restoreNovelAnchor(viewport.current, position);
        }

        itemId.current = id;
        setReady(true);

        return undefined;
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;

      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const position = latest.current;
      const id = itemId.current;

      if (position && id) {
        novelPosition(id, chapter.id, position).catch((error: unknown) =>
          reportBackgroundError("manga.novel-position", error),
        );
      }
    };
  }, [chapter.id, chapter.key, client, hit, loaded, viewport]);

  return {
    latest,
    failed,
    ready: ready || failed,
    remember() {
      const id = itemId.current;

      if (!id || !viewport.current) return;
      latest.current = novelAnchor(viewport.current);

      if (timer.current !== null) return latest.current;
      timer.current = setTimeout(() => {
        timer.current = null;
        const position = latest.current;

        if (position) {
          novelPosition(id, chapter.id, position).catch(() => setFailed(true));
        }
      }, 700);

      return latest.current;
    },
  };
}
