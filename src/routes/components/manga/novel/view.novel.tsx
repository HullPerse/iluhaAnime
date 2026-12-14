import { useCell } from "@hullperse/hp_utils/react";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Copy, ExternalLink } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  getMangaReads,
  mangaLibraryKey,
  mangaReadKeys,
  setMangaChaptersRead,
} from "@/api/manga.api";
import type { MangaChapter, MangaHit, MangaReaderInput } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import {
  novelAnchor,
  restoreNovelAnchor,
  useNovelProgress,
} from "@/hooks/manga/reader/novelProgress.hook";
import { buildMangaLink } from "@/lib/core/system/deeplink.utils";
import { ipcErrorCode } from "@/lib/core/system/ipcError.utils";
import { mangaTitleUrl } from "@/lib/manga/sourcePage.utils";
import { novelChapterQuery } from "@/lib/manga/readerQuery.utils";
import { ReaderLoading } from "@/routes/components/manga/reader/loading.reader";
import type { NovelPosition } from "@/schemas/manga.schema";
import { settingsAtoms } from "@/store/settings.store";
import NovelText from "./content.novel";
import NovelChrome, { novelChapterLabel } from "./chrome.novel";

const sourceErrors = {
  AuthRequired: "manga.novel.auth",
  PaidChapter: "manga.novel.paid",
  NotFound: "manga.novel.missing",
  Blocked: "manga.novel.blocked",
  RateLimited: "manga.novel.rate",
} as const;

export default function NovelReader({
  chapter,
  input,
  hit,
  groups,
  group,
  nsfw,
  initialAnchor,
  navigationToken,
  onPosition,
  onVisitPosition,
  onHistory,
  onPick,
  onClose,
}: {
  chapter: MangaChapter;
  input: MangaReaderInput;
  hit: MangaHit;
  groups: MangaChapter[][];
  group: number;
  nsfw: boolean;
  initialAnchor?: NovelPosition | undefined;
  navigationToken: number;
  onPosition: (anchor: NovelPosition) => void;
  onVisitPosition: (anchor: NovelPosition) => void;
  onHistory: (delta: number) => void;
  onPick: (chapter: MangaChapter) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const client = useQueryClient();
  const autoMark = useCell(settingsAtoms.mangaAutoMarkRead);
  const { pageGap = 16 } = useCell(settingsAtoms.novelReader);
  const viewport = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(0);
  const query = useQuery(novelChapterQuery(input, nsfw));
  const { latest, failed, ready, remember } = useNovelProgress({
    chapter,
    hit,
    loaded: !!query.data,
    viewport,
    initialAnchor,
  });
  const readsKey = mangaReadKeys("ranobelib", hit.id);
  const reads = useQuery({ queryKey: readsKey, queryFn: () => getMangaReads("ranobelib", hit.id) });
  const read = reads.data?.includes(chapter.key) ?? false;
  const mark = useMutation({
    scope: { id: `ranobelib:${hit.id}` },
    mutationFn: ({ keys, read }: { keys: string[]; read: boolean }) =>
      setMangaChaptersRead("ranobelib", hit, keys, read),
    onSuccess: async (keys) => {
      client.setQueryData(readsKey, keys);
      await client.invalidateQueries({ queryKey: mangaLibraryKey });
    },
  });
  const submitRead = mark.mutate;
  const previousKeys = useMemo(
    () =>
      groups
        .slice(group)
        .flatMap((rows) => (rows[0] && rows.some((row) => !row.locked) ? [rows[0].key] : [])),
    [groups, group]
  );
  const restored = useRef<number | undefined>(undefined);
  const markedDuringVisit = useRef(false);
  const code = ipcErrorCode(query.error);
  const message =
    Object.entries(sourceErrors).find(([key]) => key === code)?.[1] ?? "manga.novel.error";

  useEffect(() => {
    const element = viewport.current;

    if (!query.data || !element) return;
    const observer = new ResizeObserver(() => {
      if (latest.current) restoreNovelAnchor(element, latest.current);
    });
    observer.observe(element);

    if (pages.current) observer.observe(pages.current);

    return () => observer.disconnect();
  }, [latest, query.data]);

  useEffect(() => {
    const element = viewport.current;

    if (!element || !ready || !initialAnchor || restored.current === navigationToken) return;
    restored.current = navigationToken;
    latest.current = initialAnchor;
    restoreNovelAnchor(element, initialAnchor);
  }, [initialAnchor, latest, navigationToken, ready]);

  useEffect(() => {
    const sentinel = end.current;

    if (
      !sentinel ||
      !autoMark ||
      !query.data ||
      !reads.isSuccess ||
      mark.isPending ||
      read ||
      markedDuringVisit.current
    )
      return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (timer !== undefined) clearTimeout(timer);
        timer = entry?.isIntersecting
          ? setTimeout(() => {
              markedDuringVisit.current = true;
              submitRead({ keys: previousKeys, read: true });
            }, 1500)
          : undefined;
      },
      { root: viewport.current, threshold: 1 }
    );
    observer.observe(sentinel);

    return () => {
      observer.disconnect();

      if (timer !== undefined) clearTimeout(timer);
    };
  }, [autoMark, mark.isPending, previousKeys, query.data, read, reads.isSuccess, submitRead]);

  function openSource() {
    const url = mangaTitleUrl("ranobelib", hit.id, "mangalib.me");

    if (!url) return;
    const path = `/read/v${encodeURIComponent(chapter.volume ?? "1")}/c${encodeURIComponent(chapter.number)}`;
    const branch = chapter.branch === null ? "" : `?bid=${chapter.branch}`;
    openUrl(url.replace("/ru/book/", "/ru/") + path + branch).catch((error: unknown) =>
      reportBackgroundError("manga.novel-source", error)
    );
  }

  const currentLabel = novelChapterLabel(chapter, t);

  return (
    <NovelChrome
      title={hit.title}
      chapter={chapter}
      groups={groups}
      group={group}
      onClose={onClose}
      onHistory={onHistory}
      onJumpPosition={(value) => {
        const element = viewport.current;

        if (!element) return;
        const before = novelAnchor(element);

        if (before) onPosition(before);
        element.scrollTop = ((element.scrollHeight - element.clientHeight) * value) / 100;
        const anchor = novelAnchor(element);

        if (anchor) onVisitPosition(anchor);
      }}
      onPick={onPick}
      percent={query.data ? percent : null}
      ready={!!query.data && ready}
      illustrated={!!query.data?.images}
      actions={
        <>
          <Button
            size="icon"
            className="size-6"
            hint={t("manga.details.copyLink")}
            onClick={() => {
              writeText(
                buildMangaLink({ source: "ranobelib", id: hit.id, chapterId: chapter.id })
              ).catch((error: unknown) => reportBackgroundError("manga.copy-novel-link", error));
            }}
          >
            <Copy className="size-2.5" aria-hidden />
          </Button>
          <Button
            size="icon"
            className="size-6"
            hint={t("manga.novel.openSourceChapter")}
            aria-label={t("manga.novel.openSourceChapter")}
            onClick={() => openSource()}
          >
            <ExternalLink className="size-2.5" aria-hidden />
          </Button>
          <Button
            disabled={!query.data || !reads.isSuccess || mark.isPending}
            onClick={() => {
              markedDuringVisit.current = true;
              submitRead({ keys: [chapter.key], read: !read });
            }}
          >
            {t(read ? "manga.details.markUnread" : "manga.novel.read")}
          </Button>
        </>
      }
    >
      {(failed || mark.isError) && (
        <p
          role="status"
          className="absolute top-14 right-4 z-(--z-panel) bg-black px-2 py-1 text-xs text-white"
        >
          {t("manga.novel.positionError")}
        </p>
      )}
      {query.isPending && <ReaderLoading label={t("manga.novel.loading")} />}
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 p-3 pt-14 text-xs">
          {t(message)}
          <Button onClick={async () => query.refetch()}>{t("manga.search.retry")}</Button>
          <Button onClick={openSource}>{t("manga.novel.openSource")}</Button>
        </div>
      )}
      {query.data && (
        <div
          ref={viewport}
          role="region"
          aria-label={t("manga.novel.textArea")}
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- keyboard users need access to the chapter scroll container.
          tabIndex={0}
          className="min-h-0 flex-1 overflow-auto scroll-auto px-2 pt-12 pb-8 outline-offset-[-2px] sm:px-5"
          data-reader-scroll
          onScroll={(event) => {
            const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
            const range = scrollHeight - clientHeight;
            setPercent(range > 0 ? Math.round((scrollTop / range) * 100) : 100);
            const anchor = remember();

            if (anchor) onPosition(anchor);
          }}
        >
          <div ref={pages} lang="ru" className="grid" style={{ gap: pageGap }}>
            <NovelText
              title={chapter.title || currentLabel}
              blocks={query.data.blocks}
              manifest={query.data.images}
              imageActions={{
                openSource,
                refreshManifest: () => query.refetch({ cancelRefetch: false, throwOnError: true }),
              }}
            />
            <div ref={end} className="h-px" />
          </div>
        </div>
      )}
    </NovelChrome>
  );
}
