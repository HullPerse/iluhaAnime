import type { ChangeEvent } from "react";
import { useCallback } from "react";

import { patchSettings } from "@/store/settings.store";
import type { ThemeSchedule } from "@/types/ui/settings";

export function useThemeSchedule(themeSchedule: ThemeSchedule) {
  const handlePatchSettings = useCallback<(v: boolean) => void>(
    (v) => patchSettings({ themeSchedule: { ...themeSchedule, enabled: v } }),
    [themeSchedule],
  );
  const handleChange = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => patchSettings({ themeSchedule: { ...themeSchedule, dayStart: e.target.value } }),
    [themeSchedule],
  );
  const handleInputChange = useCallback<
    (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (e) => patchSettings({ themeSchedule: { ...themeSchedule, nightStart: e.target.value } }),
    [themeSchedule],
  );
  const handleComboboxChange = useCallback<(value: string) => void>(
    (value) => patchSettings({ themeSchedule: { ...themeSchedule, dayTheme: value } }),
    [themeSchedule],
  );

  return { handlePatchSettings, handleChange, handleInputChange, handleComboboxChange };
}
