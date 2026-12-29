import type { MangaChapter, MangaReaderInput, MangaSource } from "@/api/manga.api";
import Modal from "@/components/shared/modal.component";
import { readerChapter } from "@/lib/manga/reader.chapter.utils";
import MangaReader from "@/routes/components/manga/reader/view.reader";
import NovelReader from "@/routes/components/manga/novel/view.novel";
import { MangaHeaderActions } from "@/routes/components/manga/detail/header.actions.detail";
import { useMangaDetailView } from "@/hooks/manga/detail/view.hook";
import DetailStatus from "@/routes/components/manga/detail/status.detail";
import DetailBody from "@/routes/components/manga/detail/body.detail";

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
  } = useMangaDetailView({ source, id, nsfw, chapterKey, chapterId, onClose });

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
      <DetailStatus
        isPending={isPending}
        t={t}
        refresh={refresh}
        error={error}
        data={data}
        refetch={refetch}
        missingChapter={missingChapter}
      />
      <DetailBody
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
