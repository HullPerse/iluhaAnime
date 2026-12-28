import type { MangaCatalogPage } from "@/types/manga/catalog";
import { useQuery } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import { useRef } from "react";

import { getMangaLibrary, mangaLibraryKey } from "@/api/manga.api";
import type { MangaSource } from "@/types/manga/source";
import Pagination from "@/components/shared/pagination.component";
import { ErrorState } from "@/components/shared/state/error.state";
import { StatePanel } from "@/components/shared/state/panel.state";
import { useI18n } from "@/hooks/i18n.hook";
import { useMangaChapterCounts } from "@/hooks/manga/chapter.counts.hook";
import { ipcErrorCode } from "@/lib/core/system/ipc.error.utils";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { MangaCardMenu } from "@/routes/components/manga/card/menu.card";
import { MangaCard } from "@/routes/components/manga/card/tile.card";
import { CatalogLoadingGrid } from "@/routes/components/manga/catalog/loading.grid.catalog";
import { mangaCatalogPage as pageAtom, mangaDetail } from "@/store/manga.store";

const statePanelIcon = <Inbox className="text-hint size-8" aria-hidden />;
const handleSet: (next: number) => void = (next) => pageAtom.set(next);

export function MangaCatalogResults({
  name,
  source,
  page,
  data,
  isPending,
  error,
  onRetry,
}: {
  name: string;
  source: MangaSource;
  page: number;
  data: MangaCatalogPage | undefined;
  isPending: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLElement>(null);
  const chaptersById = useMangaChapterCounts(source, data?.items);
  const library = useQuery({
    queryKey: [...mangaLibraryKey, "all"],
    queryFn: () => getMangaLibrary(true),
  });
  const saved = new Map(
    library.data?.items
      .filter((item) => item.source === source)
      .map((item) => [item.mangaId, item]),
  );

  if (isPending) return <CatalogLoadingGrid />;

  if (error) {
    const code = ipcErrorCode(error);
    const detail =
      code === "Blocked"
        ? t("manga.search.blocked")
        : code === "RateLimited"
          ? t("manga.search.rateLimited")
          : formatErrorDetail(error);

    return (
      <ErrorState
        title={t("manga.catalog.failed")}
        message={detail}
        retryLabel={t("manga.search.retry")}
        onRetry={onRetry}
      />
    );
  }

  if (!data) return null;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-1 overflow-hidden">
      <section
        ref={scrollRef}
        data-scroll-root
        aria-label={name}
        className="windows95-border bg-field scroll-edge-fade min-h-0 w-full flex-1 [scrollbar-gutter:stable] overflow-y-auto border p-1"
      >
        {data.items.length === 0 ? (
          <StatePanel icon={statePanelIcon} title={t("manga.catalog.empty")} />
        ) : (
          <ul className="grid [grid-template-columns:repeat(auto-fill,minmax(9rem,1fr))] content-start gap-2">
            {data.items.map((hit) => (
              <li key={hit.id} className="min-w-0">
                <MangaCardMenu source={source} hit={hit}>
                  <MangaCard
                    novel={source === "ranobelib"}
                    title={hit.title}
                    cover={hit.cover}
                    mosaic={hit.suggestive}
                    entry={saved.get(hit.id)}
                    status={library.data?.statuses.find(
                      (status) => status.id === saved.get(hit.id)?.status,
                    )}
                    publicationStatus={hit.status}
                    chapters={hit.chapters ?? chaptersById.get(hit.id)}
                    onOpen={() => mangaDetail.set({ source, id: hit.id, title: hit.title })}
                  />
                </MangaCardMenu>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Pagination
        total={0}
        page={page}
        lastPage={page + Number(data.hasNext)}
        from={0}
        to={0}
        statusText={t("manga.catalog.page", { page })}
        onPageChange={handleSet}
        scrollRef={scrollRef}
      />
    </div>
  );
}
