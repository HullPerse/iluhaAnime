import type { QueryObserverResult } from "@tanstack/react-query";
import type { StreamConstants } from "@/types/player/stream";
import { useCallback, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { DualSlider } from "@/components/ui/dual.slider.component";
import {
  DEFAULT_STREAM_FILTERS,
  STREAM_EPISODES_MAX,
  STREAM_YEAR_MIN,
  isAdultAgeRating,
  streamYearMax,
  withoutAdultFilters,
} from "@/config/player/stream.filters.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useStreamConstants } from "@/hooks/stream/catalog.hook";
import type { StreamCatalogFilters } from "@/types/player/stream";

import { GenrePicker } from "@/routes/components/stream/filters/genre.filters";
import { OptionChips } from "@/routes/components/stream/filters/options.filters";
import { ToggleChip } from "@/routes/components/stream/filters/chip.filters";

export function FiltersContent({
  initial,
  onApply,
  onClose,
}: {
  initial: StreamCatalogFilters;
  onApply: (filters: StreamCatalogFilters) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [local, setLocal] = useState<StreamCatalogFilters>(initial);
  const constants = useStreamConstants(true);
  const data = constants.data;
  const yearMax = streamYearMax();
  const toggleId = useCallback<(key: "types" | "statuses" | "ageRatings", id: number) => void>(
    (key: "types" | "statuses" | "ageRatings", id: number) => {
      const selected = local[key];
      setLocal({
        ...local,
        [key]: selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id],
      });
    },
    [local, setLocal],
  );

  const patch = useCallback<(next: Partial<StreamCatalogFilters>) => void>(
    (next: Partial<StreamCatalogFilters>) => setLocal({ ...local, ...next }),
    [setLocal, local],
  );
  const filtersLoading = constants.isPending;
  const filtersFailed = !filtersLoading && constants.error !== null;

  const handleRefetch = useCallback<() => Promise<QueryObserverResult<StreamConstants, Error>>>(
    () => constants.refetch(),
    [constants],
  );
  const handleToggleId = useCallback<(id: number) => void>(
    (id) => toggleId("types", id),
    [toggleId],
  );
  const handleToggle = useCallback<(id: number) => void>(
    (id) => toggleId("statuses", id),
    [toggleId],
  );
  const handlePatch = useCallback<([from, to]: [number, number]) => void>(
    ([from, to]) =>
      patch({
        yearMin: from === STREAM_YEAR_MIN ? null : from,
        yearMax: to === yearMax ? null : to,
      }),
    [patch, yearMax],
  );
  const handleChange = useCallback<([from, to]: [number, number]) => void>(
    ([from, to]) =>
      patch({
        episodesMin: from > 0 ? from : null,
        episodesMax: to < STREAM_EPISODES_MAX ? to : null,
      }),
    [patch],
  );
  const handleSetLocal = useCallback<(checked: boolean) => void>(
    (checked) =>
      setLocal(
        checked ? { ...local, adult: true } : withoutAdultFilters(local, data?.genres ?? []),
      ),
    [setLocal, local, data],
  );
  const handleClick = useCallback<() => void>(() => {
    onApply(DEFAULT_STREAM_FILTERS);
    onClose();
  }, [onApply, onClose]);
  const handleButtonClick = useCallback<() => void>(() => {
    onApply(local);
    onClose();
  }, [onApply, local, onClose]);
  const selectedAgeRatings = new Set(local.ageRatings);

  return (
    <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto p-2">
      <renderParts.part1
        filtersLoading={filtersLoading}
        t={t}
        filtersFailed={filtersFailed}
        constants={constants}
        handleRefetch={handleRefetch}
        data={data}
        local={local}
        handleToggleId={handleToggleId}
        handleToggle={handleToggle}
        setLocal={setLocal}
        selectedAgeRatings={selectedAgeRatings}
        toggleId={toggleId}
      />
      <renderParts.part2
        yearMax={yearMax}
        local={local}
        handlePatch={handlePatch}
        t={t}
        handleChange={handleChange}
        handleSetLocal={handleSetLocal}
        handleClick={handleClick}
        handleButtonClick={handleButtonClick}
      />
    </div>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  filtersLoading,
  t,
  filtersFailed,
  constants,
  handleRefetch,
  data,
  local,
  handleToggleId,
  handleToggle,
  setLocal,
  selectedAgeRatings,
  toggleId,
}: {
  filtersLoading: boolean;
  t: ReturnType<typeof useI18n>["t"];
  filtersFailed: boolean;
  constants: ReturnType<typeof useStreamConstants>;
  handleRefetch: () => Promise<
    import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").rn<
      import("@/types/player/stream").StreamConstants,
      Error
    >
  >;
  data: import("@/types/player/stream").StreamConstants | undefined;
  local: import("@/types/player/stream").StreamCatalogFilters;
  handleToggleId: (id: number) => void;
  handleToggle: (id: number) => void;
  setLocal: React.Dispatch<
    React.SetStateAction<import("@/types/player/stream").StreamCatalogFilters>
  >;
  selectedAgeRatings: Set<number>;
  toggleId: (key: "ageRatings" | "statuses" | "types", id: number) => void;
}) {
  return (
    <>
      {filtersLoading && (
        <p className="text-hint windows95-text text-xs">{t("stream.filters.loading")}</p>
      )}
      {filtersFailed && constants.error && (
        <div className="flex items-center gap-2">
          <p className="text-destructive windows95-text min-w-0 flex-1 text-xs">
            {constants.error.message}
          </p>
          <Button className="h-6 px-2 text-xs" onClick={handleRefetch}>
            {t("stream.retry")}
          </Button>
        </div>
      )}

      {data && (
        <>
          <p className="windows95-text text-text text-xs font-bold">{t("stream.filters.types")}</p>
          <OptionChips options={data.types} selected={local.types} onToggle={handleToggleId} />

          <p className="windows95-text text-text mt-1 text-xs font-bold">
            {t("stream.filters.statuses")}
          </p>
          <OptionChips options={data.statuses} selected={local.statuses} onToggle={handleToggle} />

          <p className="windows95-text text-text mt-1 text-xs font-bold">
            {t("stream.filters.genres")}
          </p>
          <GenrePicker constants={data} filters={local} onChange={setLocal} />
        </>
      )}

      <p className="windows95-text text-text mt-1 text-xs font-bold">{t("stream.filters.age")}</p>
      {data && (
        <div className="flex flex-wrap gap-1">
          {data.ageRatings
            .filter((option) => local.adult || !isAdultAgeRating(option.id))
            .map((option) => (
              <ToggleChip
                key={option.id}
                active={selectedAgeRatings.has(option.id)}
                danger={isAdultAgeRating(option.id)}
                label={option.label}
                onToggle={() => toggleId("ageRatings", option.id)}
              />
            ))}
        </div>
      )}

      <p className="windows95-text text-text mt-1 text-xs font-bold">{t("stream.filters.year")}</p>
    </>
  );
}

function renderPart2({
  yearMax,
  local,
  handlePatch,
  t,
  handleChange,
  handleSetLocal,
  handleClick,
  handleButtonClick,
}: {
  yearMax: number;
  local: import("@/types/player/stream").StreamCatalogFilters;
  handlePatch: ([from, to]: [number, number]) => void;
  t: ReturnType<typeof useI18n>["t"];
  handleChange: ([from, to]: [number, number]) => void;
  handleSetLocal: (checked: boolean) => void;
  handleClick: () => void;
  handleButtonClick: () => void;
}) {
  return (
    <>
      <DualSlider
        wheel
        min={STREAM_YEAR_MIN}
        max={yearMax}
        step={1}
        value={[local.yearMin ?? STREAM_YEAR_MIN, local.yearMax ?? yearMax]}
        onChange={handlePatch}
      />

      <p className="windows95-text text-text mt-1 text-xs font-bold">
        {t("stream.filters.episodes")}
      </p>
      <DualSlider
        wheel
        min={0}
        max={STREAM_EPISODES_MAX}
        step={1}
        value={[local.episodesMin ?? 0, local.episodesMax ?? STREAM_EPISODES_MAX]}
        onChange={handleChange}
      />

      <label className="windows95-text mt-1 flex cursor-pointer items-center gap-2 text-xs select-none">
        <Checkbox checked={local.adult} onChange={handleSetLocal} />
        <span className="text-destructive font-bold">{t("stream.filters.nsfw")}</span>
      </label>

      <div className="mt-3 flex justify-end gap-1">
        <Button variant="outline" className="mr-auto" onClick={handleClick}>
          {t("stream.filters.reset")}
        </Button>
        <Button onClick={handleButtonClick}>{t("stream.filters.apply")}</Button>
      </div>
    </>
  );
}
