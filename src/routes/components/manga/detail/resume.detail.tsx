import { useEffect } from "react";

import type { MangaChapter, MangaSource } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useEnsureMangaHistory, useMangaHistoryEntry } from "@/hooks/manga/index.context";

function MangaResume({
  source,
  id,
  groups,
  onResume,
}: {
  source: MangaSource;
  id: string;
  groups: MangaChapter[][];
  onResume: (chapter: MangaChapter) => void;
}) {
  const { t } = useI18n();
  const ensureHistory = useEnsureMangaHistory();
  const last = useMangaHistoryEntry(source, id);

  useEffect(() => {
    ensureHistory();
  }, [ensureHistory]);

  const versions = groups.find((rows) => rows[0]?.key === last?.chapterKey) ?? [];
  const exact = versions.find((chapter) => chapter.id === last?.chapterId && !chapter.locked);
  const resume =
    source === "ranobelib" ? exact : (exact ?? versions.find((chapter) => !chapter.locked));

  return resume ? <Button onClick={() => onResume(resume)}>{t("manga.menu.resume")}</Button> : null;
}

export default MangaResume;
