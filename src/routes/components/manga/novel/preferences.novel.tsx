import { useCell } from "@hullperse/hp_utils/react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox.component";
import { novelReaderSettings } from "@/config/manga/reader.config";
import { useI18n } from "@/hooks/i18n.hook";
import { resetSetting } from "@/lib/core/system/reset.utils";
import { ReaderToolsSettings } from "@/routes/components/manga/reader/tools.settings.reader";
import { ReaderSettingsDialog } from "@/routes/components/manga/reader/settings.dialog.reader";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { NovelAppearance } from "@/routes/components/manga/novel/appearance.novel";

const sections: readonly ["text", "page", "reading", "tools"] = [
  "text",
  "page",
  "reading",
  "tools",
];

const handleResetSetting: () => void = () => resetSetting(novelReaderSettings);
const handlePatchSettings: (mangaAutoMarkRead: boolean) => void = (mangaAutoMarkRead) =>
  patchSettings({ mangaAutoMarkRead });
const handleChange: (mangaBottomBarAlways: boolean) => void = (mangaBottomBarAlways) =>
  patchSettings({ mangaBottomBarAlways });
const handleCheckboxChange: (mangaReaderAnimated: boolean) => void = (mangaReaderAnimated) =>
  patchSettings({ mangaReaderAnimated });

function NovelPreferences({
  actions,
  autoRunning,
  illustrated,
  onAutoToggle,
  onClose,
}: {
  actions: ReactNode;
  autoRunning: boolean;
  illustrated: boolean;
  onAutoToggle: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [section, setSection] = useState<(typeof sections)[number]>("text");
  const autoMark = useCell(settingsAtoms.mangaAutoMarkRead);
  const panelsAlways = useCell(settingsAtoms.mangaBottomBarAlways);
  const animated = useCell(settingsAtoms.mangaReaderAnimated);

  return (
    <ReaderSettingsDialog
      sections={sections}
      active={section}
      onSection={setSection}
      onReset={handleResetSetting}
      onClose={onClose}
    >
      {section === "text" && <NovelAppearance section="text" />}
      {section === "reading" && (
        <div className="grid gap-3">
          <label className="flex items-center justify-between gap-3">
            {t("manga.reader.autoMark")}
            <Checkbox checked={autoMark} onChange={handlePatchSettings} />
          </label>
          <label className="flex items-center justify-between gap-3">
            {t("manga.reader.bottomBarAlways")}
            <Checkbox checked={panelsAlways} onChange={handleChange} />
          </label>
          <label className="flex items-center justify-between gap-3">
            {t("manga.reader.animation")}
            <Checkbox checked={animated} onChange={handleCheckboxChange} />
          </label>
          <div className="ui-toolbar flex-wrap">{actions}</div>
        </div>
      )}
      {section === "tools" && (
        <ReaderToolsSettings
          text
          illustrated={illustrated}
          autoRunning={autoRunning}
          onAutoToggle={onAutoToggle}
        />
      )}
      {section === "page" && (
        <div className="grid gap-4">
          <NovelAppearance section="page" />
          <section className="border-muted border-y py-4">
            <NovelAppearance section="background" />
          </section>
        </div>
      )}
    </ReaderSettingsDialog>
  );
}

export default NovelPreferences;
