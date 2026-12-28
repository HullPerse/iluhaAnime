import type { ChangeEvent } from "react";
import { useCallback, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { COLOR_FORMATS } from "@/config/graphics/colors.config";
import { useI18n } from "@/hooks/i18n.hook";
import { formatColor, hexToHsv, hsvToHex, parseColor } from "@/lib/graphics/color.utils";
import type { ColorFormat, HSV } from "@/types/graphics/color";

import { SaturationValueArea } from "@/components/ui/color/area.color";
import { ChannelInputs } from "@/components/ui/color/channels.color";
import { HueSlider } from "@/components/ui/color/hue.color";

const FALLBACK_HSV: HSV = { h: 0, s: 0, v: 50 };

export function ColorPicker({
  value,
  onConfirm,
  onCancel,
}: {
  value: string;
  onConfirm: (hex: string) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [hsv, setHsv] = useState<HSV>(() => hexToHsv(value) ?? FALLBACK_HSV);
  const [format, setFormat] = useState<ColorFormat>("hex");
  const [inputText, setInputText] = useState<string>(value);
  const [editing, setEditing] = useState<boolean>(false);
  const [prevValue, setPrevValue] = useState<string>(value);

  if (value !== prevValue) {
    setPrevValue(value);
    const next = hexToHsv(value);

    if (next) setHsv(next);
  }

  const hex = hsvToHex(hsv);
  const isChannelFormat = format === "rgb" || format === "hsl";
  const displayText = editing ? inputText : formatColor(hsv, format);
  const invalid = editing && parseColor(inputText, format) === null;

  const handleTextChange = useCallback<(text: string) => void>(
    (text: string) => {
      setEditing(true);
      setInputText(text);
      const parsed = parseColor(text, format);

      if (parsed) setHsv(parsed);
    },
    [setEditing, setInputText, format, setHsv],
  );

  const handleSetHsv = useCallback<({ s, v }: { s: number; v: number }) => void>(
    ({ s, v }) => setHsv((current) => ({ ...current, s, v })),
    [setHsv],
  );
  const handleChange = useCallback<(h: number) => void>(
    (h) => setHsv((current) => ({ ...current, h })),
    [setHsv],
  );
  const handleInputChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((event) => handleTextChange(`#${event.target.value}`), [handleTextChange]);
  const handleFocus = useCallback<() => void>(() => {
    setEditing(true);
    setInputText(formatColor(hsv, format));
  }, [setEditing, setInputText, hsv, format]);
  const handleSetEditing = useCallback<() => void>(() => setEditing(false), [setEditing]);
  const handleConfirm = useCallback<() => void>(() => onConfirm(hex), [onConfirm, hex]);

  return (
    <div className="windows95-active-border bg-primary flex w-60 flex-col gap-1.5 p-2">
      <SaturationValueArea hsv={hsv} onChange={handleSetHsv} />

      <div className="flex flex-row items-center gap-2">
        <div aria-hidden className="windows95-border size-5 shrink-0" style={{ background: hex }} />
        <HueSlider hue={hsv.h} onChange={handleChange} />
      </div>

      <div className="flex flex-row items-stretch gap-1">
        <div className="windows95-active-border flex shrink-0 flex-row">
          {COLOR_FORMATS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={format === option}
              className={
                format === option
                  ? "windows95-text bg-secondary text-title-text focus-visible:outline-text px-1 text-xs font-bold focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
                  : "windows95-text bg-field text-text hover:bg-muted focus-visible:outline-text px-1 text-xs focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
              }
              onClick={() => {
                setFormat(option);
                setEditing(false);
              }}
            >
              {option.toUpperCase()}
            </button>
          ))}
        </div>

        {isChannelFormat ? (
          <ChannelInputs key={format} format={format} hsv={hsv} onChange={setHsv} />
        ) : (
          <Input
            aria-label={t("color.value")}
            aria-invalid={invalid}
            value={displayText.replace("#", "")}
            placeholder="000000"
            spellCheck={false}
            className="h-5 min-h-0 min-w-0 flex-1 px-1 text-xs uppercase"
            onChange={handleInputChange}
            onFocus={handleFocus}
            onBlur={handleSetEditing}
          />
        )}
      </div>

      <div className="flex flex-row justify-end gap-1">
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
        <Button onClick={handleConfirm}>{t("common.ok")}</Button>
      </div>
    </div>
  );
}
