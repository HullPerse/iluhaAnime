import { useCell } from "@hullperse/hp_utils/react";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { ReaderFrameSelect } from "@/routes/components/manga/reader/frame.select.reader";

const handlePatchSettings: (
  mangaReaderFrame: "none" | "dark" | "light" | "gold" | "inset" | "shadow" | "win95",
) => void = (mangaReaderFrame) => patchSettings({ mangaReaderFrame });

export function ReaderFrameControl() {
  const current = useCell(settingsAtoms.mangaReaderFrame);

  return <ReaderFrameSelect value={current} onChange={handlePatchSettings} />;
}
