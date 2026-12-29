import { mangaSources } from "@/api/manga.api";
import { RotateCw } from "lucide-react";
import type { MangaChapter, MangaPersonRole, MangaSource } from "@/api/manga.api";
import Section from "@/components/shared/section.component";
import { Button } from "@/components/ui/button.component";
import { useMangaDetailData } from "@/hooks/manga/detail.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { mangaRatingMosaic } from "@/lib/manga/nsfw.utils";
import { MangaCover } from "@/routes/components/manga/cover.manga";
import SaveManga from "@/routes/components/manga/detail/save.detail";
import { TranslationList } from "@/routes/components/manga/detail/translation.list.detail";
import MangaResume from "@/routes/components/manga/detail/resume.detail";
import { DetailPeople } from "@/routes/components/manga/detail/people.detail";

const sourceNames = new Map<MangaSource, string>(mangaSources.map(({ id, name }) => [id, name]));

function DetailBody({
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
  data: ReturnType<typeof useMangaDetailData>["data"];
  source: MangaSource;
  nsfw: boolean;
  groups: MangaChapter[][];
  id: string;
  pickChapter: (row: MangaChapter) => void;
  searchFor: (query: string, role?: MangaPersonRole, key?: string) => void;
  t: ReturnType<typeof useI18n>["t"];
  refresh: ReturnType<typeof useMangaDetailData>["refresh"];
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

export default DetailBody;
