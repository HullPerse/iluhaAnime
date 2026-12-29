import { useEffect, useState } from "react";

import { readImagePalette } from "@/lib/graphics/palette.utils";

export function useThemePalette() {
  const [paletteFile, setPaletteFile] = useState<File | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [paletteFailed, setPaletteFailed] = useState<boolean>(false);

  useEffect(() => {
    if (paletteFile === null) return;
    const url = URL.createObjectURL(paletteFile);
    const image = new window.Image();
    image.onload = () => {
      const found = readImagePalette(image);
      setPalette(found);
      setPaletteFailed(found.length === 0);
    };

    image.onerror = () => {
      setPalette([]);
      setPaletteFailed(true);
    };

    image.src = url;

    return () => {
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [paletteFile]);

  return { setPaletteFile, palette, paletteFailed };
}
