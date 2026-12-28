import { useCell } from "@hullperse/hp_utils/react";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { Star } from "lucide-react";
import { useState } from "react";

import { FilterFooter } from "@/components/shared/filters/footer.filter";
import { FilterOptionGrid } from "@/components/shared/filters/options.filter";
import { FilterListPicker } from "@/components/shared/filters/picker.filter";
import { FilterRange } from "@/components/shared/filters/range.filter";
import { FilterSection } from "@/components/shared/filters/section.filter";
import Modal from "@/components/shared/modal.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import Combobox from "@/components/ui/combobox.component";
import { Input } from "@/components/ui/input.component";
import {
  ANILIST_GENRES,
  ANILIST_NSFW_TAGS,
  ANILIST_TAGS,
  FORMATS,
  NSFW_TAG_SET,
  SEASONS,
  STATUSES,
} from "@/config/anilist/anilist.filters.config";
import { statusLabels, seasonLabels, formatLabels } from "@/config/system/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import { defaultAniListFilters } from "@/lib/anilist/anilist.filters.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { AniListFilterProps, AniListFilters } from "@/types/anilist/anilist";

import { InlineDetail } from "@/routes/components/anilist/detail/inline.detail";
import { DiscoveryCard } from "@/routes/components/anilist/random/discovery.random";

const filterRangeSuffix = <Star className="size-3" fill="currentColor" aria-hidden />;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };
function FiltersModal({
  open,
  filters,
  isLocal,
  onApply,
  onReset,
  onClose,
  onRandom,
  randomPending,
  discovery,
  entryLookup,
  detail,
}: AniListFilterProps) {
  const { t } = useI18n();
  const manga = useCell(anilistMangaMode);
  const [local, setLocal] = useState<AniListFilters>(filters);
  const [detailId, setDetailId] = useState<number | null>(null);

  if (!open) return null;

  if (detailId != null) {
    return (
      <InlineDetail
        initialId={detailId}
        detail={detail}
        onBack={() => setDetailId(null)}
        onClose={onClose}
      />
    );
  }

  const { handleDiscoveryBack, showDiscovery, toggleAdult, handleReset, nsfwTags, regularTags } =
    logicPart1({ discovery, setLocal, onReset, onClose, local });

  return (
    <renderParts.part1
      t={t}
      showDiscovery={showDiscovery}
      onClose={onClose}
      handleDiscoveryBack={handleDiscoveryBack}
      discovery={discovery}
      entryLookup={entryLookup}
      setDetailId={setDetailId}
      isLocal={isLocal}
      local={local}
      setLocal={setLocal}
      regularTags={regularTags}
      nsfwTags={nsfwTags}
      manga={manga}
      toggleAdult={toggleAdult}
      randomPending={randomPending}
      onRandom={onRandom}
      handleReset={handleReset}
      onApply={onApply}
    />
  );
}

export default FiltersModal;

function logicPart1({
  discovery,
  setLocal,
  onReset,
  onClose,
  local,
}: {
  discovery: import("@/types/core/discovery").RandomDiscovery;
  setLocal: React.Dispatch<React.SetStateAction<import("@/types/anilist/anilist").AniListFilters>>;
  onReset: () => void;
  onClose: () => void;
  local: import("@/types/anilist/anilist").AniListFilters;
}) {
  const { close: handleDiscoveryBack } = discovery;
  const showDiscovery = discovery.open && discovery.current != null;

  const toggleAdult = () => {
    setLocal((p) => ({
      ...p,
      adult: !p.adult,
      tags: p.adult ? p.tags.filter((tag) => !NSFW_TAG_SET.has(tag)) : p.tags,
    }));
  };

  const handleReset = () => {
    setLocal(defaultAniListFilters(settingsAtoms.anilistAdultContent.get()));
    onReset();
    onClose();
  };

  const nsfwTags = local.tags.filter((tag) => NSFW_TAG_SET.has(tag));
  const regularTags = local.tags.filter((tag) => !NSFW_TAG_SET.has(tag));

  return { handleDiscoveryBack, showDiscovery, toggleAdult, handleReset, nsfwTags, regularTags };
}

function renderPart1({
  t,
  showDiscovery,
  onClose,
  handleDiscoveryBack,
  discovery,
  entryLookup,
  setDetailId,
  isLocal,
  local,
  setLocal,
  regularTags,
  nsfwTags,
  manga,
  toggleAdult,
  randomPending,
  onRandom,
  handleReset,
  onApply,
}: {
  t: ReturnType<typeof useI18n>["t"];
  showDiscovery: boolean;
  onClose: () => void;
  handleDiscoveryBack: () => void;
  discovery: import("@/types/core/discovery").RandomDiscovery;
  entryLookup: import("@/types/anilist/entries").EntryLookup;
  setDetailId: React.Dispatch<React.SetStateAction<number | null>>;
  isLocal: boolean;
  local: import("@/types/anilist/anilist").AniListFilters;
  setLocal: React.Dispatch<React.SetStateAction<import("@/types/anilist/anilist").AniListFilters>>;
  regularTags: string[];
  nsfwTags: string[];
  manga: boolean;
  toggleAdult: () => void;
  randomPending: boolean;
  onRandom: (filters: import("@/types/anilist/anilist").AniListFilters) => void;
  handleReset: () => void;
  onApply: (filters: import("@/types/anilist/anilist").AniListFilters) => void;
}) {
  return (
    <Modal
      header={t(showDiscovery ? "anilist.random.title" : "anilist.filters.title")}
      onClose={onClose}
      onBack={showDiscovery ? handleDiscoveryBack : undefined}
      className="w-xl"
    >
      {showDiscovery && discovery.current ? (
        <DiscoveryCard
          item={{ media: discovery.current, entry: entryLookup.get(discovery.current.id) }}
          nav={{
            index: discovery.index,
            total: discovery.total,
            canPrev: discovery.canPrev,
            busy: discovery.pending,
            onPrev: discovery.prev,
            onNext: discovery.reroll,
            onReroll: discovery.reroll,
            onDetails: setDetailId,
          }}
        />
      ) : (
        <div className="flex flex-col gap-3 overflow-y-auto p-2">
          {isLocal && (
            <p className="windows95-text text-hint text-xs">{t("anilist.filters.local.note")}</p>
          )}

          <FilterListPicker
            title={t("anilist.filters.genres")}
            placeholder={t("anilist.filters.genre.placeholder")}
            options={ANILIST_GENRES.map((genre) => ({ id: genre, label: genre }))}
            selected={local.genres}
            onChange={(next) => setLocal((p) => ({ ...p, genres: next }))}
          />

          <FilterListPicker
            title={t("anilist.filters.tags")}
            placeholder={t("anilist.filters.tag.placeholder")}
            options={ANILIST_TAGS.map((tag) => ({ id: tag, label: tag }))}
            selected={regularTags}
            onChange={(next) => setLocal((p) => ({ ...p, tags: [...nsfwTags, ...next] }))}
          />

          {local.adult && (
            <FilterListPicker
              title={t("anilist.filters.nsfw.tags")}
              placeholder={t("anilist.filters.nsfw.placeholder")}
              options={ANILIST_NSFW_TAGS.map((tag) => ({ id: tag, label: tag }))}
              selected={nsfwTags}
              onChange={(next) => setLocal((p) => ({ ...p, tags: [...regularTags, ...next] }))}
            />
          )}

          <renderParts.part2 t={t} manga={manga} local={local} setLocal={setLocal} />

          <renderParts.part3 t={t} local={local} setLocal={setLocal} isLocal={isLocal} />

          <FilterRange
            title={t("anilist.filters.release.year")}
            min={1960}
            max={2026}
            step={1}
            value={local.year[0] === 0 && local.year[1] === 0 ? [1960, 2026] : local.year}
            onChange={(year) => setLocal((p) => ({ ...p, year }))}
          />

          <FilterRange
            title={t("anilist.filters.episodes")}
            min={0}
            max={2000}
            step={1}
            value={local.episodes[0] === 0 && local.episodes[1] === 0 ? [0, 2000] : local.episodes}
            onChange={(episodes) => setLocal((p) => ({ ...p, episodes }))}
          />

          <FilterRange
            title={t("anilist.filters.score")}
            min={0}
            max={100}
            step={1}
            suffix={filterRangeSuffix}
            value={local.score[0] === 0 && local.score[1] === 0 ? [0, 100] : local.score}
            onChange={(score) => setLocal((p) => ({ ...p, score }))}
          />

          <label className="windows95-text mt-1 flex cursor-pointer items-center gap-2 select-none">
            <Checkbox checked={local.adult} disabled={isLocal} onChange={toggleAdult} />
            <span className="text-destructive">{t("anilist.filters.adult")}</span>
          </label>

          <FilterFooter
            randomPending={randomPending}
            onRandom={() => onRandom(local)}
            onReset={handleReset}
            onApply={() => {
              onApply(local);
              onClose();
            }}
          />
        </div>
      )}
    </Modal>
  );
}

function renderPart2({
  t,
  manga,
  local,
  setLocal,
}: {
  t: ReturnType<typeof useI18n>["t"];
  manga: boolean;
  local: import("@/types/anilist/anilist").AniListFilters;
  setLocal: React.Dispatch<React.SetStateAction<import("@/types/anilist/anilist").AniListFilters>>;
}) {
  return (
    <>
      <FilterSection title={t("anilist.filters.format")}>
        <FilterOptionGrid
          options={[
            ...(manga ? ["MANGA", "ONE_SHOT", "NOVEL"] : FORMATS).map((format) => ({
              id: format,
              label: t(formatLabels[format]),
            })),
            { id: "", label: t("anilist.filters.any") },
          ]}
          selected={[local.format]}
          onToggle={(format) => setLocal((p) => ({ ...p, format }))}
        />
      </FilterSection>

      <FilterSection title={t("anilist.filters.status")}>
        <FilterOptionGrid
          options={[
            ...STATUSES.map((status) => ({ id: status, label: t(statusLabels[status]) })),
            { id: "", label: t("anilist.filters.any") },
          ]}
          selected={[local.status]}
          onToggle={(status) => setLocal((p) => ({ ...p, status }))}
        />
      </FilterSection>

      <FilterSection title={t("anilist.filters.season.and.year")}>
        <div className="flex items-center gap-2">
          <Combobox
            className="w-24"
            label={t("anilist.filters.season")}
            value={local.season}
            onChange={(season) => setLocal((p) => ({ ...p, season }))}
            options={[
              { value: "", label: t("anilist.filters.any") },
              ...SEASONS.map((season) => ({
                value: season,
                label: t(seasonLabels[season]),
              })),
            ]}
          />
          <Input
            type="number"
            placeholder={t("anilist.filters.year.placeholder")}
            aria-label={t("anilist.filters.year.placeholder")}
            className="w-20"
            value={local.seasonYear ?? ""}
            onChange={(event) =>
              setLocal((p) => ({
                ...p,
                seasonYear: event.target.value ? Number(event.target.value) : null,
              }))
            }
          />
        </div>
      </FilterSection>
    </>
  );
}

function renderPart3({
  t,
  local,
  setLocal,
  isLocal,
}: {
  t: ReturnType<typeof useI18n>["t"];
  local: import("@/types/anilist/anilist").AniListFilters;
  setLocal: React.Dispatch<React.SetStateAction<import("@/types/anilist/anilist").AniListFilters>>;
  isLocal: boolean;
}) {
  return (
    <>
      <FilterSection title={t("anilist.filters.sort")}>
        <Combobox
          className="w-full"
          label={t("anilist.filters.sort")}
          value={local.sort}
          disabled={isLocal}
          onChange={(sort) => setLocal((p) => ({ ...p, sort }))}
          options={[
            { value: "", label: t("anilist.filters.sort.relevance") },
            { value: "SCORE_DESC", label: t("anilist.filters.sort.score.desc") },
            { value: "SCORE_ASC", label: t("anilist.filters.sort.score.asc") },
            {
              value: "POPULARITY_DESC",
              label: t("anilist.filters.sort.popularity.desc"),
            },
            {
              value: "TRENDING_DESC",
              label: t("anilist.filters.sort.trending.desc"),
            },
            {
              value: "START_DATE_DESC",
              label: t("anilist.filters.sort.start.date.desc"),
            },
          ]}
        />
      </FilterSection>

      <FilterSection title={t("anilist.filters.source")}>
        <Combobox
          className="w-full"
          label={t("anilist.filters.source")}
          value={local.source}
          disabled={isLocal}
          onChange={(source) => setLocal((p) => ({ ...p, source }))}
          options={[
            { value: "", label: t("anilist.filters.any") },
            { value: "ORIGINAL", label: t("anilist.filters.source.original") },
            { value: "MANGA", label: t("anilist.filters.source.manga") },
            {
              value: "LIGHT_NOVEL",
              label: t("anilist.filters.source.light.novel"),
            },
            {
              value: "VISUAL_NOVEL",
              label: t("anilist.filters.source.visual.novel"),
            },
            {
              value: "VIDEO_GAME",
              label: t("anilist.filters.source.video.game"),
            },
            { value: "NOVEL", label: t("anilist.filters.source.novel") },
            { value: "WEB_MANGA", label: t("anilist.filters.source.web.manga") },
            { value: "OTHER", label: t("anilist.filters.source.other") },
          ]}
        />
      </FilterSection>

      <FilterSection title={t("anilist.filters.country")}>
        <FilterOptionGrid
          disabled={isLocal}
          options={[
            { id: "", label: t("anilist.filters.country.any") },
            { id: "JP", label: t("anilist.filters.country.japan") },
            { id: "CN", label: t("anilist.filters.country.china") },
            { id: "KR", label: t("anilist.filters.country.korea") },
          ]}
          selected={[local.country]}
          onToggle={(country) => setLocal((p) => ({ ...p, country }))}
        />
      </FilterSection>
    </>
  );
}
