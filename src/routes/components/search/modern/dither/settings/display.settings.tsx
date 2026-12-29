import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import Slider from "@/components/ui/range.component";
import {
  WALLPAPER_DISPLAY_PRESETS,
  WALLPAPER_DISPLAY_SLIDERS,
} from "@/config/graphics/wallpaper.config";
import { useI18n } from "@/hooks/i18n.hook";
import { ShadowControls } from "@/routes/components/search/modern/dither/shadow.dither";
import { patchSettings } from "@/store/settings.store";
import type { WallpaperDispFilters } from "@/types/ui/settings";
import type { WallpaperShadow } from "@/types/ui/settings";

const handlePatchSettings: (checked: boolean) => void = (checked) =>
  patchSettings({ wallpaperScanlines: checked });

function DisplayOptions({
  t,
  displayFilters,
  patchDisplayFilters,
  scanlines,
  searchShadow,
  wallpaperShadow,
  save,
}: {
  t: ReturnType<typeof useI18n>["t"];
  displayFilters: WallpaperDispFilters;
  patchDisplayFilters: (partial: Partial<WallpaperDispFilters>) => void;
  scanlines: boolean;
  searchShadow: WallpaperShadow;
  wallpaperShadow: WallpaperShadow;
  save: () => void;
}) {
  return (
    <>
      <section className="flex w-full flex-col gap-1">
        <h3 className="windows95-text text-xs font-bold">{t("search.dither.display.title")}</h3>
        <div className="flex flex-row gap-1">
          {WALLPAPER_DISPLAY_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              className="h-5 flex-1 px-1 text-xs"
              title={t(preset.label)}
              onClick={() => patchSettings({ wallpaperFilters: { ...preset.filters } })}
            >
              {t(preset.label)}
            </Button>
          ))}
        </div>
        {WALLPAPER_DISPLAY_SLIDERS.map((row) => (
          <Slider
            key={row.key}
            label={t(row.label)}
            min={row.min}
            max={row.max}
            step={row.step}
            value={displayFilters[row.key]}
            onChange={(value) => patchDisplayFilters({ [row.key]: value })}
          />
        ))}
        <div className="flex flex-row gap-2">
          <label className="flex cursor-pointer flex-row items-center gap-1">
            <Checkbox checked={scanlines} onChange={handlePatchSettings} />
            <span className="windows95-text text-xs">{t("search.dither.display.scanlines")}</span>
          </label>
        </div>
        <ShadowControls
          heading={t("search.dither.display.shadow.title")}
          value={searchShadow}
          showLength={false}
          onPatch={(partial) => patchSettings({ searchShadow: { ...searchShadow, ...partial } })}
        />
        <ShadowControls
          heading={t("search.dither.display.shadow.wallpaper")}
          value={wallpaperShadow}
          onPatch={(partial) =>
            patchSettings({ wallpaperShadow: { ...wallpaperShadow, ...partial } })
          }
        />
      </section>

      <section className="mt-auto flex w-full flex-row gap-2">
        <Button className="flex-1" variant="success" onClick={() => save()}>
          {t("search.dither.save")}
        </Button>
      </section>
    </>
  );
}

export default DisplayOptions;
