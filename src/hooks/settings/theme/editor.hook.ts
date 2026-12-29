import type { ChangeEvent, Dispatch, RefObject, SetStateAction } from "react";
import { useCallback } from "react";

import { buildThemeColors } from "@/lib/graphics/palette.utils";
import type { ThemeColorKey, ThemeDefinition } from "@/types/graphics/theme";

export function useThemeEditorActions({
  palette,
  selected,
  fileRef,
  setColors,
  setName,
}: {
  palette: string[];
  selected: ThemeColorKey;
  fileRef: RefObject<HTMLInputElement | null>;
  setColors: Dispatch<SetStateAction<ThemeDefinition["colors"]>>;
  setName: Dispatch<SetStateAction<string>>;
}) {
  const handleColorPatch = useCallback<(key: ThemeColorKey, value: string) => void>(
    (key: ThemeColorKey, value: string) => setColors((prev) => ({ ...prev, [key]: value })),
    [setColors],
  );
  const handleSetName = useCallback<(e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void>(
    (e) => setName(e.target.value),
    [setName],
  );
  const handleClick = useCallback<() => void | undefined>(
    () => fileRef.current?.click(),
    [fileRef],
  );
  const handleSetColors = useCallback<() => void>(
    () => setColors((prev) => ({ ...prev, ...buildThemeColors(palette) })),
    [setColors, palette],
  );
  const handlePatchColor = useCallback<(color: string) => void>(
    (color) => handleColorPatch(selected, color),
    [handleColorPatch, selected],
  );
  const handleChange = useCallback<(value: number) => void>(
    (value) => setColors((prev) => ({ ...prev, autocompleteOpacity: value })),
    [setColors],
  );
  const handleButtonClick = useCallback<() => void>(
    () =>
      setColors((prev) => ({
        ...prev,
        autocomplete: prev.muted,
        autocompleteOpacity: 0.6,
      })),
    [setColors],
  );

  return {
    handleColorPatch,
    handleSetName,
    handleClick,
    handleSetColors,
    handlePatchColor,
    handleChange,
    handleButtonClick,
  };
}
