import type { FontOption } from "@/types/ui/font.theme";
import { useMemo } from "react";

import { systemApi } from "@/api/system.api";
import Combobox from "@/components/ui/combobox.component";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { readCachedFonts, writeCachedFonts } from "@/lib/ui/font.cache.utils";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

const handlePatchSettings: (v: string) => void = (v) => patchSettings({ appFont: v || null });

export function FontSelector() {
  const appFont = useCell(settingsAtoms.appFont);
  const { t } = useI18n();
  const initialFonts = useMemo<string[]>(() => readCachedFonts(), []);
  const fontsQuery = useAppQuery("slow", {
    queryKey: queryKeys.systemFonts(),
    queryFn: async () => {
      const list = await systemApi.listSystemFonts();
      writeCachedFonts(list);

      return list;
    },
    enabled: initialFonts.length === 0,
    staleTime: Infinity,
  });
  const fonts = fontsQuery.data ?? initialFonts;
  const loading = fonts.length === 0 && (fontsQuery.isLoading || fontsQuery.isFetching);
  const error = fontsQuery.error == null ? null : t("settings.font.load.error");

  const options = useMemo<{ value: string; label: string; style?: React.CSSProperties }[]>(() => {
    const base: FontOption[] = [];
    const seen = new Set<string>();
    const push = (value: string, label: string, style?: React.CSSProperties) => {
      if (seen.has(value.toLowerCase())) return;
      seen.add(value.toLowerCase());
      base.push({ value, label, style });
    };

    push("iluhaAnime", "iluhaAnime", { fontFamily: '"iluhaAnime"' });
    push("", t("settings.font.default"));

    for (const f of fonts) {
      const escaped = f.replace(/"/g, '\\"');
      push(f, f, { fontFamily: `"${escaped}"` });
    }

    return base;
  }, [fonts, t]);

  if (loading && fonts.length === 0) {
    return (
      <div className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-0.5">
        <span className="windows95-text text-text flex items-center text-xs font-bold">
          {t("settings.font.title")}
        </span>
        <div className="flex flex-col gap-0.5">
          <span className="text-hint text-xs">{t("common.loading")}</span>
          {error && <span className="text-destructive text-xs">{error}</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-0.5">
      <span className="windows95-text text-text flex items-center text-xs font-bold">
        {t("settings.font.title")}
      </span>
      <div className="flex flex-col gap-0.5">
        <Combobox
          value={appFont ?? ""}
          onChange={handlePatchSettings}
          options={options}
          indexed
          className="max-w-xs"
        />
        {error && <span className="text-destructive text-xs">{error}</span>}
      </div>
    </div>
  );
}
