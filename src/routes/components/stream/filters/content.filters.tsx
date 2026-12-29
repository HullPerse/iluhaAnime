import type { QueryObserverResult } from "@tanstack/react-query";
import type { StreamConstants } from "@/types/player/stream";
import { useCallback, useState } from "react";
import {
  DEFAULT_STREAM_FILTERS,
  STREAM_EPISODES_MAX,
  STREAM_YEAR_MIN,
  streamYearMax,
  withoutAdultFilters,
} from "@/config/player/stream.filters.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useStreamConstants } from "@/hooks/stream/catalog.hook";
import type { StreamCatalogFilters } from "@/types/player/stream";
import FilterFields from "@/routes/components/stream/filters/fields.filters";
import FilterRanges from "@/routes/components/stream/filters/ranges.filters";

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
      <FilterFields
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
      <FilterRanges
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
