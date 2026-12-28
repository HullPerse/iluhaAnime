import { RotateCw } from "lucide-react";
import { useReaderNavigation } from "@/hooks/manga/reader/navigation.hook";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mangaSources } from "@/api/manga.api";
import type { MangaChapter, MangaPersonRole, MangaReaderInput, MangaSource } from "@/api/manga.api";
import Modal from "@/components/shared/modal.component";
import Section from "@/components/shared/section.component";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { useMangaDetailData } from "@/hooks/manga/detail.hook";
import { useReadingPresence } from "@/hooks/manga/reader/presence.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { groupChapters, readerChapter, translationId } from "@/lib/manga/reader.chapter.utils";
import { mangaRatingMosaic } from "@/lib/manga/nsfw.utils";
import MangaReader from "@/routes/components/manga/reader/view.reader";
import NovelReader from "@/routes/components/manga/novel/view.novel";
import { MangaCover } from "@/routes/components/manga/cover.manga";
import SaveManga from "@/routes/components/manga/detail/save.detail";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { searchLocalManga } from "@/store/manga.store";
import { TranslationList } from "@/routes/components/manga/detail/translation.list.detail";
import MangaResume from "@/routes/components/manga/detail/resume.detail";
import { MangaHeaderActions } from "@/routes/components/manga/detail/header.actions.detail";
import { DetailPeople } from "@/routes/components/manga/detail/people.detail";

const sourceNames = new Map<MangaSource, string>(mangaSources.map(({ id, name }) => [id, name]));

function resumeChapter(
  rows: MangaChapter[],
  source: MangaSource,
  chapterId?: string,
  chapterKey?: string,
) {
  const exact = rows.find((row) => row.id === chapterId && !row.locked);

  return source === "ranobelib"
    ? exact
    : (exact ?? rows.find((row) => row.key === chapterKey && !row.locked));
}

function MangaDetail({
  source,
  id,
  title,
  chapterKey,
  chapterId,
  nsfw,
  onClose,
}: {
  source: MangaSource;
  id: string;
  title: string;
  chapterKey?: string;
  chapterId?: string;
  nsfw: boolean;
  onClose: () => void;
}) {
  const {
    t,
    navigation,
    chapter,
    setChapter,
    missingChapter,
    data,
    error,
    isPending,
    refetch,
    refresh,
    groups,
    reading,
    pickChapter,
    searchFor,
    handlePositionAnchor,
    handleVisit,
    handleMove,
    handleSetChapter,
    handlePosition,
    handleHistory,
    handleVisitPage,
    handleClose,
  } = useLogicPart1({ source, id, nsfw, chapterKey, chapterId, onClose });

  if (reading && chapter && data) {
    const group = groups.findIndex((rows) => rows[0]?.key === chapter.key);
    const readerInput = (row: MangaChapter): MangaReaderInput => ({
      source,
      mangaId: id,
      chapterId: row.id,
      number: row.number,
      volume: row.volume,
      branch: row.branch,
    });

    if (source === "ranobelib") {
      return (
        <NovelReader
          key={chapter.id}
          chapter={chapter}
          input={readerInput(chapter)}
          initialAnchor={navigation.anchor}
          navigationToken={navigation.token}
          onPosition={handlePositionAnchor}
          onVisitPosition={handleVisit}
          onHistory={handleMove}
          hit={data.title}
          groups={groups}
          group={group}
          nsfw={nsfw}
          onPick={pickChapter}
          onClose={handleSetChapter}
        />
      );
    }

    const nextChapter = readerChapter(groups[group - 1] ?? [], chapter);
    const jump = (index: number) => {
      const target = readerChapter(groups[index] ?? [], chapter);

      return target ? () => setChapter(target) : undefined;
    };

    const chapters = groups.flatMap((rows) => {
      const target = readerChapter(rows, chapter);

      return target ? [target] : [];
    });

    return (
      <MangaReader
        key={chapter.id}
        navigationToken={navigation.token}
        initialPage={navigation.page}
        onPosition={handlePosition}
        onHistory={handleHistory}
        onVisitPage={handleVisitPage}
        chapter={readerInput(chapter)}
        nextChapter={nextChapter ? readerInput(nextChapter) : undefined}
        title={data.title.title}
        hit={data.title}
        chapters={chapters}
        onJump={(target) => setChapter(target)}
        chapterKey={chapter.key}
        previousKeys={groups
          .slice(group)
          .flatMap((rows) => (rows[0] && rows.some((row) => !row.locked) ? [rows[0].key] : []))}
        previous={jump(group + 1)}
        next={jump(group - 1)}
        onClose={handleClose}
      />
    );
  }

  return (
    <Modal
      header={data?.title.title ?? title}
      onClose={onClose}
      className="w-208 max-w-[94%]"
      contentClassName="min-h-0 overflow-hidden!"
      headerActions={
        <MangaHeaderActions source={source} id={id} hit={data?.title} onClose={onClose} />
      }
    >
      <renderParts.part1
        isPending={isPending}
        t={t}
        refresh={refresh}
        error={error}
        data={data}
        refetch={refetch}
        missingChapter={missingChapter}
      />
      <renderParts.part2
        data={data}
        source={source}
        nsfw={nsfw}
        groups={groups}
        id={id}
        pickChapter={pickChapter}
        searchFor={searchFor}
        t={t}
        refresh={refresh}
      />
    </Modal>
  );
}

export default MangaDetail;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  isPending,
  t,
  refresh,
  error,
  data,
  refetch,
  missingChapter,
}: {
  isPending: boolean;
  t: ReturnType<typeof useI18n>["t"];
  refresh: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    {
      title: {
        id: string;
        title: string;
        cover: string | null;
        status?: string | null | undefined;
        chapters?: number | null | undefined;
        suggestive: boolean;
        rating: string;
        aliases: string[];
        externalIds: { anilist: number | null; mal: number | null };
        webUrl?: string | null | undefined;
      };
      description: string | null;
      authors: string[];
      artists: string[];
      authorKeys?: string[] | undefined;
      artistKeys?: string[] | undefined;
      genres: string[];
      release: string | null;
      chapters: {
        id: string;
        number: string;
        volume: string | null;
        key: string;
        title: string | null;
        language: "en" | "ru";
        group: string | null;
        locked: boolean;
        lockReason: "closed" | "external" | "paid" | null;
        availableAt: string | null;
        branch: number | null;
      }[];
      notification?: { newChapters: number; statusChange: [string, string] | null } | undefined;
    },
    Error,
    void,
    unknown
  >;
  error: Error | null;
  data:
    | {
        title: {
          id: string;
          title: string;
          cover: string | null;
          status?: string | null | undefined;
          chapters?: number | null | undefined;
          suggestive: boolean;
          rating: string;
          aliases: string[];
          externalIds: { anilist: number | null; mal: number | null };
          webUrl?: string | null | undefined;
        };
        description: string | null;
        authors: string[];
        artists: string[];
        authorKeys?: string[] | undefined;
        artistKeys?: string[] | undefined;
        genres: string[];
        release: string | null;
        chapters: {
          id: string;
          number: string;
          volume: string | null;
          key: string;
          title: string | null;
          language: "en" | "ru";
          group: string | null;
          locked: boolean;
          lockReason: "closed" | "external" | "paid" | null;
          availableAt: string | null;
          branch: number | null;
        }[];
        notification?: { newChapters: number; statusChange: [string, string] | null } | undefined;
      }
    | undefined;
  refetch: (
    options?: import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").cn,
  ) => Promise<
    import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").rn<
      {
        title: {
          id: string;
          title: string;
          cover: string | null;
          status?: string | null | undefined;
          chapters?: number | null | undefined;
          suggestive: boolean;
          rating: string;
          aliases: string[];
          externalIds: { anilist: number | null; mal: number | null };
          webUrl?: string | null | undefined;
        };
        description: string | null;
        authors: string[];
        artists: string[];
        authorKeys?: string[] | undefined;
        artistKeys?: string[] | undefined;
        genres: string[];
        release: string | null;
        chapters: {
          id: string;
          number: string;
          volume: string | null;
          key: string;
          title: string | null;
          language: "en" | "ru";
          group: string | null;
          locked: boolean;
          lockReason: "closed" | "external" | "paid" | null;
          availableAt: string | null;
          branch: number | null;
        }[];
        notification?: { newChapters: number; statusChange: [string, string] | null } | undefined;
      },
      Error
    >
  >;
  missingChapter: boolean;
}) {
  return (
    <>
      {isPending && (
        <div
          role="status"
          className="windows95-border bg-field text-hint flex min-h-40 items-center justify-center gap-2 text-xs"
        >
          <SmallLoader size={3} />
          {t("manga.details.loading")}
        </div>
      )}
      {(refresh.error || (error && !data)) && (
        <div
          role="alert"
          className="windows95-border bg-field flex flex-wrap items-center gap-2 p-2 text-xs"
        >
          {t(refresh.error ? "manga.details.refreshFailed" : "manga.details.failed")}
          <Button
            onClick={async () => {
              if (refresh.error) refresh.mutate();
              else await refetch();
            }}
          >
            {t("manga.search.retry")}
          </Button>
        </div>
      )}
      {missingChapter && <p role="status">{t("manga.reader.chapterUnavailable")}</p>}
    </>
  );
}

function renderPart2({
  data,
  source,
  nsfw,
  groups,
  id,
  pickChapter,
  searchFor,
  t,
  refresh,
}: {
  data:
    | {
        title: {
          id: string;
          title: string;
          cover: string | null;
          status?: string | null | undefined;
          chapters?: number | null | undefined;
          suggestive: boolean;
          rating: string;
          aliases: string[];
          externalIds: { anilist: number | null; mal: number | null };
          webUrl?: string | null | undefined;
        };
        description: string | null;
        authors: string[];
        artists: string[];
        authorKeys?: string[] | undefined;
        artistKeys?: string[] | undefined;
        genres: string[];
        release: string | null;
        chapters: {
          id: string;
          number: string;
          volume: string | null;
          key: string;
          title: string | null;
          language: "en" | "ru";
          group: string | null;
          locked: boolean;
          lockReason: "closed" | "external" | "paid" | null;
          availableAt: string | null;
          branch: number | null;
        }[];
        notification?: { newChapters: number; statusChange: [string, string] | null } | undefined;
      }
    | undefined;
  source: import("@/types/manga/source").MangaSource;
  nsfw: boolean;
  groups: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  }[][];
  id: string;
  pickChapter: (row: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  }) => void;
  searchFor: (
    query: string,
    role?: import("@/types/manga/source").MangaPersonRole,
    key?: string,
  ) => void;
  t: ReturnType<typeof useI18n>["t"];
  refresh: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    {
      title: {
        id: string;
        title: string;
        cover: string | null;
        status?: string | null | undefined;
        chapters?: number | null | undefined;
        suggestive: boolean;
        rating: string;
        aliases: string[];
        externalIds: { anilist: number | null; mal: number | null };
        webUrl?: string | null | undefined;
      };
      description: string | null;
      authors: string[];
      artists: string[];
      authorKeys?: string[] | undefined;
      artistKeys?: string[] | undefined;
      genres: string[];
      release: string | null;
      chapters: {
        id: string;
        number: string;
        volume: string | null;
        key: string;
        title: string | null;
        language: "en" | "ru";
        group: string | null;
        locked: boolean;
        lockReason: "closed" | "external" | "paid" | null;
        availableAt: string | null;
        branch: number | null;
      }[];
      notification?: { newChapters: number; statusChange: [string, string] | null } | undefined;
    },
    Error,
    void,
    unknown
  >;
}) {
  return (
    data && (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 text-xs">
        <section className="flex min-w-0 shrink-0 items-start gap-2">
          <div className="flex w-[clamp(6rem,18vw,9rem)] shrink-0 flex-col gap-1">
            <MangaCover
              src={data.title.cover}
              novel={source === "ranobelib"}
              mosaic={mangaRatingMosaic(data.title.rating, { [source]: nsfw }, source)}
              className="windows95-border bg-field w-full"
            />
            <SaveManga
              source={source}
              hit={data.title}
              unread={groups.filter((rows) => rows.some((row) => !row.locked)).length}
              nsfw={nsfw}
            />
            <MangaResume
              source={source}
              id={id}
              groups={groups}
              nsfw={nsfw}
              onResume={pickChapter}
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-1">
              <h2 className="windows95-text min-w-0 flex-1 text-sm leading-tight font-bold wrap-anywhere">
                <Button
                  variant="bare"
                  size="none"
                  className="windows95-text text-text w-full cursor-pointer border-0 bg-transparent p-0 text-start text-sm leading-tight font-bold whitespace-normal hover:underline"
                  onClick={() => searchFor(data.title.title)}
                  hint={t("manga.details.searchByTitle")}
                  aria-label={`${t("manga.details.searchByTitle")}: ${data.title.title}`}
                >
                  {data.title.title}
                </Button>
              </h2>
            </div>
            <div className="flex flex-wrap gap-1">
              {[sourceNames.get(source), data.release].filter(Boolean).map((label) => (
                <span
                  key={label}
                  className="windows95-small-border bg-secondary text-title-text windows95-text px-1 py-0.5 leading-tight font-bold"
                >
                  {label}
                </span>
              ))}
            </div>
            <DetailPeople
              label={t("manga.details.authors")}
              people={data.authors}
              keys={data.authorKeys}
              credit="author"
              searchLabel={t("manga.details.searchByPerson")}
              onSearch={(name, key) => searchFor(name, "author", key)}
            />
            <DetailPeople
              label={t("manga.details.artists")}
              people={data.artists}
              keys={data.artistKeys}
              credit="artist"
              searchLabel={t("manga.details.searchByPerson")}
              onSearch={(name, key) => searchFor(name, "artist", key)}
            />
            {data.genres.length > 0 && (
              <ul className="flex flex-wrap gap-1">
                {[...new Set(data.genres)].map((genre) => (
                  <li
                    key={genre}
                    className="windows95-small-border bg-field px-1 py-0.5 wrap-anywhere"
                  >
                    {genre}
                  </li>
                ))}
              </ul>
            )}
            {data.description && (
              <Section
                header={t("anilist.details.description")}
                className="windows95-text bg-field overflow-y-auto leading-relaxed whitespace-pre-line"
              >
                <textarea
                  readOnly
                  value={data.description}
                  aria-label={t("anilist.details.description")}
                  className="text-text windows95-text bg-field h-36 max-h-64 min-h-18 w-full resize-y overflow-y-auto text-xs wrap-break-word whitespace-pre-wrap outline-0"
                />
              </Section>
            )}
          </div>
        </section>
        <section className="windows95-border bg-field flex min-h-0 flex-1 flex-col overflow-hidden">
          <h3 className="bg-secondary text-title-text windows95-text shrink-0 px-1 py-0.5 font-bold">
            {t("manga.details.chapters")}
          </h3>
          <div className="flex min-h-0 flex-1 flex-col gap-1 p-1">
            <TranslationList
              groups={groups}
              source={source}
              hit={data.title}
              onPick={pickChapter}
              refreshAction={
                <Button
                  size="icon"
                  className="size-6 shrink-0"
                  loading={refresh.isPending}
                  hint={t("manga.details.refresh")}
                  onClick={() => refresh.mutate()}
                >
                  <RotateCw className="size-3.5" aria-hidden />
                </Button>
              }
            />
          </div>
        </section>
      </div>
    )
  );
}

function useLogicPart1({
  source,
  id,
  nsfw,
  chapterKey,
  chapterId,
  onClose,
}: {
  source: import("@/types/manga/source").MangaSource;
  id: string;
  nsfw: boolean;
  chapterKey: string | undefined;
  chapterId: string | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const navigation = useReaderNavigation();
  const chapter = navigation.chapter;
  const setChapter = navigation.visit;
  const [missingChapter, setMissingChapter] = useState<boolean>(false);
  const visitedHistory = useRef<boolean>(false);
  const { data, error, isPending, refetch, refresh } = useMangaDetailData(source, id, nsfw);
  const groups = useMemo<MangaChapter[][]>(() => groupChapters(data?.chapters ?? []), [data]);
  const reading = chapter !== null && data !== undefined;
  useReadingPresence(data?.title.title, chapter?.number);
  useEffect(() => {
    const condition = (!chapterKey && !chapterId) || !data || visitedHistory.current;

    if (condition) return;
    visitedHistory.current = true;
    const row = resumeChapter(data.chapters, source, chapterId, chapterKey);

    if (row) setChapter(row);
    else setMissingChapter(true);
  }, [chapterId, chapterKey, data, setChapter, source]);
  const pickChapter = (row: MangaChapter) => {
    if (source === "ranobelib") {
      const key = `${source}:${id}`;
      const previous = settingsAtoms.mangaTranslation.get();
      const value = translationId(row, true);

      if (previous[key] !== value) {
        patchSettings({ mangaTranslation: { ...previous, [key]: value } });
      }
    }

    setChapter(row);
  };

  const searchFor = (query: string, role?: MangaPersonRole, key?: string) => {
    const value = query.trim();

    if (!value) return;
    onClose();
    searchLocalManga(
      value,
      role ? { name: value, role, ...(key ? { key } : {}), source } : undefined,
    );
  };

  const handlePositionAnchor = useCallback<
    (anchor: {
      block: number;
      fingerprint: string;
      offset: number;
      ratio: number;
      at: number;
    }) => void
  >((anchor) => navigation.positionAnchor(anchor), [navigation]);
  const handleVisit = useCallback<
    (anchor: {
      block: number;
      fingerprint: string;
      offset: number;
      ratio: number;
      at: number;
    }) => void
  >((anchor) => navigation.visit(chapter, undefined, anchor), [navigation, chapter]);
  const handleMove = useCallback<(delta: number) => void>(
    (delta) => navigation.move(delta),
    [navigation],
  );
  const handleSetChapter = useCallback<() => void>(() => setChapter(null), [setChapter]);
  const handlePosition = useCallback<(page: number) => void>(
    (page) => navigation.position(page),
    [navigation],
  );
  const handleHistory = useCallback<(delta: number) => void>(
    (delta) => navigation.move(delta),
    [navigation],
  );
  const handleVisitPage = useCallback<(page: number) => void>(
    (page) => navigation.visit(chapter, page),
    [navigation, chapter],
  );
  const handleClose = useCallback<() => void>(() => setChapter(null), [setChapter]);

  return {
    t,
    navigation,
    chapter,
    setChapter,
    missingChapter,
    data,
    error,
    isPending,
    refetch,
    refresh,
    groups,
    reading,
    pickChapter,
    searchFor,
    handlePositionAnchor,
    handleVisit,
    handleMove,
    handleSetChapter,
    handlePosition,
    handleHistory,
    handleVisitPage,
    handleClose,
  };
}
