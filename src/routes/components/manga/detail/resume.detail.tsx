import { useQuery } from "@tanstack/react-query";
import { getMangaHistory, mangaHistoryKey } from "@/api/manga.api";
import type { MangaChapter, MangaSource } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

function MangaResume({
  source,
  id,
  groups,
  nsfw,
  onResume,
}: {
  source: MangaSource;
  id: string;
  groups: MangaChapter[][];
  nsfw: boolean;
  onResume: (chapter: MangaChapter) => void;
}) {
  const { t } = useI18n();
  const history = useQuery({
    queryKey: [...mangaHistoryKey, nsfw],
    queryFn: () => getMangaHistory(nsfw),
  });
  const last = history.data?.find((row) => row.source === source && row.mangaId === id);
  const versions = groups.find((rows) => rows[0]?.key === last?.chapterKey) ?? [];
  const exact = versions.find((chapter) => chapter.id === last?.chapterId && !chapter.locked);
  const resume =
    source === "ranobelib" ? exact : (exact ?? versions.find((chapter) => !chapter.locked));

  return resume ? <Button onClick={() => onResume(resume)}>{t("manga.menu.resume")}</Button> : null;
}

export default MangaResume;
