import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { ImageSettingsProps } from "@/types/ui/player/settings";

import PlayerSlider from "@/routes/components/player/media/slider.player";
import { Row } from "@/routes/components/player/media/settings/row.settings";
import { Section } from "@/routes/components/player/media/settings/section.settings";

export function ImageSettings({
  settings,
  onPatchSettings,
  primOptions,
  trcOptions,
  tonemapOptions,
}: ImageSettingsProps) {
  const { t } = useI18n();

  return (
    <>
      <Section title={t("player.media.settings.filters")}>
        <Row label={t("player.media.settings.deband")}>
          <Checkbox
            checked={settings.deband}
            onChange={(deband) => onPatchSettings({ deband })}
            aria-label={t("player.media.settings.deband")}
          />
        </Row>
        <PlayerSlider
          label={t("player.media.settings.brightness")}
          min={0}
          max={200}
          step={1}
          value={settings.brightness}
          format={(value) => `${value}%`}
          onChange={(value) => onPatchSettings({ brightness: value })}
        />
        <PlayerSlider
          label={t("player.media.settings.contrast")}
          min={0}
          max={200}
          step={1}
          value={settings.contrast}
          format={(value) => `${value}%`}
          onChange={(value) => onPatchSettings({ contrast: value })}
        />
        <PlayerSlider
          label={t("player.media.settings.saturation")}
          min={0}
          max={200}
          step={1}
          value={settings.saturation}
          format={(value) => `${value}%`}
          onChange={(value) => onPatchSettings({ saturation: value })}
        />
        <PlayerSlider
          label={t("player.media.settings.hue")}
          min={-100}
          max={100}
          step={1}
          value={settings.hue}
          format={(value) => `${value}`}
          onChange={(value) => onPatchSettings({ hue: value })}
        />
      </Section>
      <Section title={t("player.media.settings.image")}>
        <Row label={t("player.media.settings.target.prim")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.target.prim")}
            value={settings.targetPrim}
            options={primOptions}
            onChange={(value) => onPatchSettings({ targetPrim: value })}
          />
        </Row>
        <Row label={t("player.media.settings.target.trc")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.target.trc")}
            value={settings.targetTrc}
            options={trcOptions}
            onChange={(value) => onPatchSettings({ targetTrc: value })}
          />
        </Row>
        <Row label={t("player.media.settings.tonemap")}>
          <Select
            className="flex-1"
            label={t("player.media.settings.tonemap")}
            value={settings.toneMap}
            options={tonemapOptions}
            onChange={(value) => onPatchSettings({ toneMap: value })}
          />
        </Row>
        {settings.toneMap === "manual" && (
          <>
            <PlayerSlider
              label={t("player.media.settings.target.peak")}
              min={100}
              max={10_000}
              step={50}
              value={settings.targetPeak}
              format={(value) => `${Math.round(value)} nits`}
              onChange={(value) => onPatchSettings({ targetPeak: value })}
            />
            <Row label={t("player.media.settings.hdr.compute.peak")}>
              <Checkbox
                checked={settings.hdrComputePeak}
                onChange={(value) => onPatchSettings({ hdrComputePeak: value })}
                aria-label={t("player.media.settings.hdr.compute.peak")}
              />
            </Row>
          </>
        )}
      </Section>
    </>
  );
}
