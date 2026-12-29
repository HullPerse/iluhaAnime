import type { Dispatch, SetStateAction } from "react";

import { Checkbox } from "@/components/ui/checkbox.component";
import Combobox from "@/components/ui/combobox.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { ThemeComponents, ThemeDefinition } from "@/types/graphics/theme";

export function ShapeSection({
  radius,
  setRadius,
  bevel,
  setBevel,
  overlay,
  setOverlay,
  cardMeta,
  setCardMeta,
  titlebarArt,
  setTitlebarArt,
}: {
  radius: NonNullable<ThemeDefinition["radius"]>;
  setRadius: Dispatch<SetStateAction<NonNullable<ThemeDefinition["radius"]>>>;
  bevel: NonNullable<ThemeDefinition["bevel"]>;
  setBevel: Dispatch<SetStateAction<NonNullable<ThemeDefinition["bevel"]>>>;
  overlay: NonNullable<ThemeDefinition["overlay"]>;
  setOverlay: Dispatch<SetStateAction<NonNullable<ThemeDefinition["overlay"]>>>;
  cardMeta: NonNullable<ThemeComponents["cardMeta"]>;
  setCardMeta: Dispatch<SetStateAction<NonNullable<ThemeComponents["cardMeta"]>>>;
  titlebarArt: boolean;
  setTitlebarArt: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useI18n();

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1">
      <div className="flex items-center gap-2 px-1">
        <span className="windows95-text text-text w-24 shrink-0 truncate">
          {t("settings.theme.shape.radius")}
        </span>
        <Combobox<typeof radius>
          value={radius}
          onChange={setRadius}
          options={[
            { value: "none", label: t("settings.theme.shape.radius.none") },
            { value: "frame", label: t("settings.theme.shape.radius.frame") },
            { value: "all", label: t("settings.theme.shape.radius.all") },
          ]}
          className="max-w-xs"
        />
      </div>
      <div className="flex items-center gap-2 px-1">
        <span className="windows95-text text-text w-24 shrink-0 truncate">
          {t("settings.theme.shape.bevel")}
        </span>
        <Combobox<typeof bevel>
          value={bevel}
          onChange={setBevel}
          options={[
            { value: "raised", label: t("settings.theme.shape.bevel.raised") },
            { value: "flat", label: t("settings.theme.shape.bevel.flat") },
          ]}
          className="max-w-xs"
        />
      </div>
      <div className="flex items-center gap-2 px-1">
        <span className="windows95-text text-text w-24 shrink-0 truncate">
          {t("settings.theme.shape.overlay")}
        </span>
        <Combobox<typeof overlay>
          value={overlay}
          onChange={setOverlay}
          options={[
            { value: "none", label: t("settings.theme.shape.overlay.none") },
            { value: "scanlines", label: t("settings.theme.shape.overlay.scanlines") },
            { value: "grid", label: t("settings.theme.shape.overlay.grid") },
          ]}
          className="max-w-xs"
        />
      </div>
      <div className="flex items-center gap-2 px-1">
        <span className="windows95-text text-text w-24 shrink-0 truncate">
          {t("settings.theme.components.cardMeta")}
        </span>
        <Combobox<typeof cardMeta>
          value={cardMeta}
          onChange={setCardMeta}
          options={[
            { value: "full", label: t("settings.theme.components.cardMeta.full") },
            { value: "short", label: t("settings.theme.components.cardMeta.short") },
          ]}
          className="max-w-xs"
        />
      </div>
      <label className="windows95-text text-text flex cursor-pointer items-center gap-2 px-1 select-none">
        <Checkbox checked={titlebarArt} onChange={setTitlebarArt} />
        {t("settings.theme.components.titlebarArt")}
      </label>
    </div>
  );
}
