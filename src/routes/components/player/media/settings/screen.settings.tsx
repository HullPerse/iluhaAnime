import Select from "@/components/ui/select.component";
import { CRT_CURVATURES } from "@/config/settings/modes.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { ScreenSettingsProps } from "@/types/ui/player/settings";
import type { PlayerSettings } from "@/types/player/video.player";
import { isOneOf } from "@hullperse/hp_utils/is";

import { Row } from "@/routes/components/player/media/settings/row.settings";

export function ScreenSettings({
  settings,
  handlePatchSettings,
  modeOptions,
  handleChange,
  cabinetOptions,
  handleSelectChange,
  modeDef,
  curvatureOptions,
  onPatchSettings,
}: ScreenSettingsProps) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-1">
      <Row label={t("player.media.settings.loupe")}>
        <Select<PlayerSettings["loupeMode"]>
          className="flex-1"
          label={t("player.media.settings.loupe")}
          value={settings.loupeMode}
          options={[
            { value: "off", label: t("player.media.settings.loupe.off") },
            { value: "native", label: t("player.media.settings.loupe.native") },
            { value: "shader", label: t("player.media.settings.loupe.shader") },
          ]}
          onChange={handlePatchSettings}
        />
      </Row>
      <Row label={t("player.media.settings.mode")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.mode")}
          value={settings.playerMode}
          options={modeOptions}
          onChange={handleChange}
        />
      </Row>
      <Row label={t("player.media.settings.cabinet")}>
        <Select
          className="flex-1"
          label={t("player.media.settings.cabinet")}
          value={settings.cabinet}
          options={cabinetOptions}
          onChange={handleSelectChange}
        />
      </Row>
      {modeDef.curvatureEditable && (
        <Row label={t("player.media.settings.curvature")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.curvature")}
            value={String(settings.crtCurvature)}
            options={curvatureOptions}
            onChange={(value) => {
              const curvature = Number(value);

              if (isOneOf(curvature, CRT_CURVATURES)) {
                onPatchSettings({ crtCurvature: curvature });
              }
            }}
          />
        </Row>
      )}
    </div>
  );
}
