import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { DualSlider } from "@/components/ui/dual/slider.dual";
import { STREAM_EPISODES_MAX, STREAM_YEAR_MIN } from "@/config/player/stream.filters.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { StreamCatalogFilters } from "@/types/player/stream";

function FilterRanges({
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
  local: StreamCatalogFilters;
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

export default FilterRanges;
