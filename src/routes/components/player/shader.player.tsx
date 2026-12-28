import { cn } from "cn";
import { ChevronDown, ChevronUp, Clock } from "lucide-react";
import { useState, useCallback, useMemo } from "react";

import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { CATEGORY_ORDER, SHADER_CATEGORY_LABELS } from "@/config/graphics/shaders.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { ShaderInfoListSchema } from "@/schemas/upscale.schema";
import { formatETA } from "@/lib/core/text/time.utils";
import type { ShaderPlayerProps as Props } from "@/types/player/player";
import type { ShaderInfo } from "@/types/core/upscale";

function ShaderPicker({ value, onChange, gpuBackend, durationSecs }: Props) {
  const { t } = useI18n();
  const [openCategories, setOpenCategories] = useState<Set<string>>(
    new Set(["upscale", "restore"]),
  );

  const { data: shaders = [] } = useAppQuery("static", {
    queryKey: queryKeys.shaders(),
    queryFn: () => invokeValidated("list_anime4k_shaders", ShaderInfoListSchema),
  });

  const grouped = useMemo<Map<string, ShaderInfo[]>>(() => {
    const map = new Map<string, ShaderInfo[]>();

    for (const cat of CATEGORY_ORDER) {
      map.set(
        cat,
        shaders.filter((s) => s.category === cat),
      );
    }

    return map;
  }, [shaders]);

  const selectedSet = useMemo<Set<string>>(() => new Set(value), [value]);

  const isDisabled = useCallback<(shader: ShaderInfo) => boolean>(
    (shader: ShaderInfo) => {
      if (!shader.available) return true;

      if (!shader.exclusive_group) return false;

      return shaders.some(
        (s) =>
          s.id !== shader.id &&
          s.exclusive_group === shader.exclusive_group &&
          selectedSet.has(s.id),
      );
    },
    [shaders, selectedSet],
  );

  const shaderTitle = useCallback<(shader: ShaderInfo) => string>(
    (shader: ShaderInfo) =>
      shader.available
        ? shader.description
        : `${shader.description} - ${t("player.shader.unavailable")}`,
    [t],
  );

  const handleToggle = useCallback<(shader: ShaderInfo) => void>(
    (shader: ShaderInfo) => {
      const next = new Set(selectedSet);

      if (shader.exclusive_group) {
        for (const s of shaders) {
          if (s.id !== shader.id && s.exclusive_group === shader.exclusive_group) {
            next.delete(s.id);
          }
        }

        if (next.has(shader.id)) {
          next.delete(shader.id);
        } else {
          next.add(shader.id);
        }
      } else {
        if (next.has(shader.id)) {
          next.delete(shader.id);
        } else {
          next.add(shader.id);
        }
      }

      onChange([...next]);
    },
    [shaders, selectedSet, onChange],
  );

  const eta = useMemo<string>(() => {
    if (!durationSecs || durationSecs <= 0) return "";
    const baseSpeed = { nvenc: 5.0, amf: 1.8, qsv: 1.5, cpu: 2.0 }[gpuBackend] || 2.0;
    const penalty = value.reduce((acc, id) => {
      const sf = shaders.find((s) => s.id === id)?.speed_factor ?? 1;

      return acc * sf;
    }, 1);
    const totalSpeed = baseSpeed * Math.max(penalty, 0.05);

    return formatETA(durationSecs / totalSpeed, t, "minute");
  }, [value, shaders, gpuBackend, durationSecs, t]);

  const toggleCategory = useCallback<(cat: string) => void>((cat: string) => {
    setOpenCategories((prev) => {
      const next = new Set(prev);

      if (next.has(cat)) next.delete(cat);
      else next.add(cat);

      return next;
    });
  }, []);

  if (shaders.length === 0) {
    return <div className="windows95-text p-1 text-xs">{t("player.shader.loading")}</div>;
  }

  return (
    <div className="windows95-border bg-field flex flex-col gap-1 border p-1">
      <renderParts.part1 t={t} eta={eta} />

      <renderParts.part2
        grouped={grouped}
        openCategories={openCategories}
        toggleCategory={toggleCategory}
        t={t}
        selectedSet={selectedSet}
        isDisabled={isDisabled}
        shaderTitle={shaderTitle}
        handleToggle={handleToggle}
      />
    </div>
  );
}

export default ShaderPicker;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({ t, eta }: { t: ReturnType<typeof useI18n>["t"]; eta: string }) {
  return (
    <div className="windows95-text flex items-center justify-between text-xs font-bold">
      <span>{t("player.shader.title")}</span>
      {eta && (
        <span className="text-muted-foreground flex items-center gap-1">
          <Clock className="size-3" />
          {eta}
        </span>
      )}
    </div>
  );
}

function renderPart2({
  grouped,
  openCategories,
  toggleCategory,
  t,
  selectedSet,
  isDisabled,
  shaderTitle,
  handleToggle,
}: {
  grouped: Map<string, import("@/types/core/upscale").ShaderInfo[]>;
  openCategories: Set<string>;
  toggleCategory: (cat: string) => void;
  t: ReturnType<typeof useI18n>["t"];
  selectedSet: Set<string>;
  isDisabled: (shader: import("@/types/core/upscale").ShaderInfo) => boolean;
  shaderTitle: (shader: import("@/types/core/upscale").ShaderInfo) => string;
  handleToggle: (shader: import("@/types/core/upscale").ShaderInfo) => void;
}) {
  return CATEGORY_ORDER.map((cat) => {
    const items = grouped.get(cat) || [];

    if (items.length === 0) return null;
    const isOpen = openCategories.has(cat);
    const hasExclusive = items.some((s) => s.exclusive_group !== null);

    return (
      <div key={cat} className="flex flex-col gap-0.5">
        <Button
          variant="bare"
          size="none"
          className="windows95-text flex items-center gap-1 text-left text-xs hover:underline"
          onClick={() => toggleCategory(cat)}
        >
          {isOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          {t(SHADER_CATEGORY_LABELS[cat] ?? toLocaleKey(cat))}
        </Button>

        {isOpen && (
          <div className={cn("flex flex-col gap-0.5 pl-4")}>
            {hasExclusive ? (
              <div className="flex flex-wrap gap-2">
                {items.map((shader) => {
                  const checked = selectedSet.has(shader.id);
                  const disabled = isDisabled(shader);

                  return (
                    <label
                      key={shader.id}
                      className={cn(
                        "windows95-text flex cursor-pointer items-center gap-1 text-xs select-none",
                        disabled && "cursor-default opacity-50",
                      )}
                      title={shaderTitle(shader)}
                    >
                      <Checkbox
                        checked={checked}
                        onChange={() => handleToggle(shader)}
                        disabled={disabled}
                      />
                      <span className={cn(!shader.available && "line-through")}>
                        {shader.id
                          .replace(/^(restore_|upscale_)/, "")
                          .replaceAll(/_/g, " ")
                          .toUpperCase()}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              items.map((shader) => {
                const checked = selectedSet.has(shader.id);
                const disabled = !shader.available;

                return (
                  <label
                    key={shader.id}
                    className={cn(
                      "windows95-text flex cursor-pointer items-center gap-1 text-xs select-none",
                      disabled && "cursor-default opacity-50",
                    )}
                    title={shaderTitle(shader)}
                  >
                    <Checkbox
                      checked={checked}
                      onChange={() => handleToggle(shader)}
                      disabled={disabled}
                    />
                    <span className={cn(disabled && "line-through")}>
                      {shader.id
                        .replaceAll(/_/g, " ")
                        .replace(/^./u, (c: string) => c.toUpperCase())}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  });
}
