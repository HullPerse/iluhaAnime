import { useCallback } from "react";
import { Checkbox } from "@/components/ui/checkbox.component";
import { ColorPickerTrigger } from "@/components/ui/color/trigger.color";
import Slider from "@/components/ui/range.component";
import { WALLPAPER_SHADOW_SIDE_KEYS } from "@/config/graphics/wallpaper.config";
import { useI18n } from "@/hooks/i18n.hook";
import { toLocaleKey } from "@/lib/locale/key.utils";
import type { WallpaperShadow } from "@/types/ui/settings";

export function ShadowControls({
  heading,
  value,
  onPatch,
  showLength = true,
}: {
  heading: string;
  value: WallpaperShadow;
  onPatch: (partial: Partial<WallpaperShadow>) => void;
  showLength?: boolean;
}) {
  const { t } = useI18n();

  const handlePatch = useCallback<(length: number) => void>(
    (length) => onPatch({ length }),
    [onPatch],
  );
  const handleChange = useCallback<(softness: number) => void>(
    (softness) => onPatch({ softness }),
    [onPatch],
  );
  const handleSliderChange = useCallback<(intensity: number) => void>(
    (intensity) => onPatch({ intensity }),
    [onPatch],
  );

  return (
    <>
      <h3 className="windows95-text text-xs font-bold">{heading}</h3>
      <div className="flex flex-row gap-2">
        {WALLPAPER_SHADOW_SIDE_KEYS.map((side) => (
          <label key={side} className="flex cursor-pointer flex-row items-center gap-1">
            <Checkbox
              checked={value.sides[side]}
              onChange={(checked) => onPatch({ sides: { ...value.sides, [side]: checked } })}
            />
            <span className="windows95-text text-xs">
              {t(toLocaleKey(`search.dither.display.shadow.${side}`))}
            </span>
          </label>
        ))}
      </div>
      {showLength && (
        <Slider
          label={t("search.dither.display.shadow.length")}
          min={0}
          max={100}
          step={1}
          suffix="px"
          value={value.length}
          onChange={handlePatch}
        />
      )}
      <Slider
        label={t("search.dither.display.shadow.softness")}
        min={0}
        max={100}
        step={1}
        suffix="px"
        value={value.softness}
        onChange={handleChange}
      />
      <Slider
        label={t("search.dither.display.shadow.intensity")}
        min={0}
        max={100}
        step={5}
        value={value.intensity}
        onChange={handleSliderChange}
      />
      <div className="flex flex-row items-center gap-1">
        <span className="windows95-text text-xs">{t("search.dither.display.shadow.color")}</span>
        <ColorPickerTrigger value={value.color} onChange={(color) => onPatch({ color })} />
      </div>
    </>
  );
}
