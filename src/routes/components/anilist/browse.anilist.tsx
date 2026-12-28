import { useCell } from "@hullperse/hp_utils/react";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { SearchX, Star } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { TabLoader } from "@/components/shared/loader/tab.loader";
import Modal from "@/components/shared/modal.component";
import Pagination from "@/components/shared/pagination.component";
import { EmptyState } from "@/components/shared/state/empty.state";
import Tabs from "@/components/shared/tabs.component";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { getBrowseSort, BROWSE_TABS } from "@/config/search/browse.config";
import { BROWSE_GENRE_COUNT } from "@/config/anilist/anilist.filters.config";
import { listStatusLabels, seasonLabels, statusLabels } from "@/config/system/labels.config";
import { BROWSE_PAGE_SIZE } from "@/config/system/pagination.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { getStatusColor } from "@/lib/anilist/entries.utils";
import { hasRating } from "@/lib/anilist/anilist.score.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { paginate } from "@/lib/core/text/pagination.utils";
import type { ActivityDetailBundle } from "@/types/anilist/anilist";
import type { BrowseTab } from "@/types/anilist/anilist";

import { InlineDetail } from "@/routes/components/anilist/detail/inline.detail";

function BrowseAnimeModal({
  onClose,
  entries,
  detail,
}: {
  onClose: () => void;
  entries: Map<
    number,
    {
      progress: number | null;
      score: number | null;
      list_status: string;
    }
  >;
  detail: ActivityDetailBundle;
}) {
  const { t } = useI18n();
  const manga = useCell(anilistMangaMode);
  const [activeTab, setActiveTab] = useState<BrowseTab>("popular");
  const [detailId, setDetailId] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<number>(1);

  const { data = [], isLoading } = useAppQuery("slow", {
    queryKey: [...queryKeys.anilistBrowse(activeTab), manga],
    queryFn: () =>
      anilistApi.search({
        mediaType: manga ? "MANGA" : "ANIME",
        query: null,
        sort: getBrowseSort(activeTab),
        adult: false,
        perPage: BROWSE_PAGE_SIZE,
        maxPages: 1,
      }),
  });

  const { total, from, to, lastPage } = usePagination(data.length, BROWSE_PAGE_SIZE, page, setPage);

  useEffect(() => {
    setPage(1);
  }, []);
  const paged = paginate(data, page, BROWSE_PAGE_SIZE);
  const listLoading = isLoading;
  const listEmpty = !listLoading && paged.length === 0;
  const listReady = !listLoading && !listEmpty;

  const handleSetDetailId = useCallback<() => void>(() => setDetailId(null), [setDetailId]);

  if (detailId != null) {
    return (
      <InlineDetail
        initialId={detailId}
        detail={detail}
        onBack={handleSetDetailId}
        onClose={onClose}
      />
    );
  }

  return (
    <Modal
      header={t(BROWSE_TABS.find((tab) => tab.id === activeTab)?.key ?? BROWSE_TABS[0].key)}
      onClose={onClose}
      className="w-3xl"
    >
      <renderParts.part1
        t={t}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        scrollRef={scrollRef}
        listLoading={listLoading}
        listEmpty={listEmpty}
        listReady={listReady}
        paged={paged}
        entries={entries}
        setDetailId={setDetailId}
      />

      <renderParts.part2
        total={total}
        page={page}
        lastPage={lastPage}
        from={from}
        to={to}
        setPage={setPage}
        scrollRef={scrollRef}
      />
    </Modal>
  );
}

export default BrowseAnimeModal;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  activeTab,
  setActiveTab,
  scrollRef,
  listLoading,
  listEmpty,
  listReady,
  paged,
  entries,
  setDetailId,
}: {
  t: ReturnType<typeof useI18n>["t"];
  activeTab: import("@/types/anilist/anilist").BrowseTab;
  setActiveTab: React.Dispatch<React.SetStateAction<import("@/types/anilist/anilist").BrowseTab>>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  listLoading: boolean;
  listEmpty: boolean;
  listReady: boolean;
  paged: import("@/types/anilist/anilist").AniMedia[];
  entries: Map<number, { progress: number | null; score: number | null; list_status: string }>;
  setDetailId: React.Dispatch<React.SetStateAction<number | null>>;
}) {
  return (
    <>
      <div className="shrink-0">
        <Tabs
          ariaLabel={t("common.sections")}
          tabs={BROWSE_TABS.map((tab) => ({ id: tab.id, label: t(tab.key) }))}
          activeTab={activeTab}
          onChange={(id) => setActiveTab(id)}
        />
      </div>

      <div ref={scrollRef} className="flex flex-1 flex-col gap-1 overflow-y-auto p-1">
        {listLoading && <TabLoader className="flex-1" />}
        {listEmpty && (
          <EmptyState icon={SearchX} title={t("common.no.results")} className="flex-1 p-4" />
        )}
        {listReady &&
          paged.map((item) => {
            const entry = entries.get(item.id);
            const statusLabel = entry
              ? t(toLocaleKey(listStatusLabels[entry.list_status] ?? entry.list_status))
              : "";

            return (
              <Button
                variant="bare"
                size="none"
                key={item.id}
                className="windows95-active-border bg-primary hover:bg-surface flex w-full flex-row p-2 text-left hover:cursor-pointer"
                onClick={() => setDetailId(item.id)}
              >
                {item.cover_url && (
                  <ImageComponent
                    src={item.cover_url}
                    alt=""
                    className="windows95-active-border h-20 w-14 shrink-0 object-cover"
                  />
                )}
                <div className="ml-2 flex min-w-0 flex-1 flex-col">
                  <span className="windows95-text flex items-center truncate font-bold">
                    {entry && (
                      <span
                        className="windows95-border mt-0.5 mr-0.5 shrink-0"
                        role="img"
                        aria-label={statusLabel}
                        title={statusLabel}
                        style={{
                          display: "inline-block",
                          width: 10,
                          height: 10,
                          backgroundColor: getStatusColor(entry.list_status),
                        }}
                      />
                    )}

                    {item.title}
                  </span>
                  <div className="windows95-text mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs">
                    {hasRating(item.score) && (
                      <span className="bg-secondary text-primary flex flex-row items-center gap-0.5 px-1 font-bold">
                        <Star className="size-3 fill-white" aria-hidden /> {item.score}
                      </span>
                    )}
                    {item.format && (
                      <span className="windows95-border bg-field px-1">{item.format}</span>
                    )}
                    {typeof item.episodes === "number" && item.episodes > 0 && (
                      <span>
                        {item.episodes} {t("anilist.details.eps.short")}
                      </span>
                    )}
                    <span>
                      {t(toLocaleKey(statusLabels[item.status.toUpperCase()] ?? item.status))}
                    </span>
                    {item.season !== null &&
                      typeof item.season_year === "number" &&
                      item.season_year > 0 && (
                        <span>
                          {t(toLocaleKey(seasonLabels[item.season] ?? item.season))}{" "}
                          {item.season_year}
                        </span>
                      )}
                  </div>
                  {item.genres.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {item.genres.slice(0, BROWSE_GENRE_COUNT).map((g) => (
                        <span key={g} className="windows95-border bg-field px-1 text-xs">
                          {g}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </Button>
            );
          })}
      </div>
    </>
  );
}

function renderPart2({
  total,
  page,
  lastPage,
  from,
  to,
  setPage,
  scrollRef,
}: {
  total: number;
  page: number;
  lastPage: number;
  from: number;
  to: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    total > 0 && (
      <Pagination
        total={total}
        page={page}
        lastPage={lastPage}
        from={from}
        to={to}
        onPageChange={setPage}
        scrollRef={scrollRef}
      />
    )
  );
}
