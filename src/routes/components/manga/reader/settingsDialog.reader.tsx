import { useCell } from "@hullperse/hp_utils/react";
import { RefreshCw, X } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import Modal from "@/components/shared/modal.component";
import { cn } from "cn";
import { Button } from "@/components/ui/button.component";
import { SelectPortalContainerContext } from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { settingsAtoms } from "@/store/settings.store";

type SettingsSection = "text" | "reading" | "page" | "background" | "tools";

export function ReaderSettingsDialog<Section extends SettingsSection>({
  sections,
  active,
  onSection,
  onReset,
  onClose,
  children,
}: {
  sections: readonly Section[];
  active: Section;
  onSection: (section: Section) => void;
  onReset: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const modern = useCell(settingsAtoms.readerSettingsStyle) === "modern";
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);

  const header = t("manga.reader.settings");
  const resetLabel = t("manga.reader.settings.reset");
  const resetButton = (
    <Button
      size="icon"
      className="size-5"
      onClick={onReset}
      title={resetLabel}
      aria-label={resetLabel}
    >
      <RefreshCw className="size-3" aria-hidden />
    </Button>
  );
  const content = (
    <div
      ref={modern ? setPortal : undefined}
      data-reader-ui
      className="@container flex min-h-0 flex-1 flex-col"
    >
      {!modern && (
        <header className="ui-titlebar shrink-0 justify-between">
          <h2>{header}</h2>
          <div className="flex shrink-0 items-center gap-0.5">
            {resetButton}
            <Button size="icon" className="size-5" onClick={onClose} aria-label={t("common.close")}>
              <X className="size-3" aria-hidden />
            </Button>
          </div>
        </header>
      )}
      <nav
        aria-label={header}
        className={cn("ui-toolbar shrink-0 flex-wrap", modern && "border-muted border-b p-2")}
      >
        {sections.map((section) => (
          <Button
            key={section}
            variant={section === active ? "outline" : "default"}
            aria-pressed={section === active}
            className={modern ? "min-w-24" : "flex-1"}
            onClick={() => onSection(section)}
          >
            {t(`manga.reader.settings.${section}`)}
          </Button>
        ))}
      </nav>
      <div className={cn("min-h-0 overflow-y-auto", modern ? "p-4 @sm:p-5" : "p-2")}>
        {children}
      </div>
    </div>
  );

  if (!modern) {
    return (
      <aside
        aria-label={header}
        className="ui-panel text-text absolute inset-y-0 right-0 z-(--z-raised) flex w-80 max-w-[calc(100%-1rem)] flex-col overflow-hidden text-xs"
      >
        {content}
      </aside>
    );
  }

  return (
    <Modal
      header={header}
      headerActions={resetButton}
      onClose={onClose}
      width="lg"
      trackOverlay={false}
      className="reader-settings-dialog text-text max-h-[calc(100dvh-2rem)] max-w-[calc(100%-1rem)]"
      contentClassName="gap-0 overflow-hidden p-0 [scrollbar-gutter:auto]"
    >
      <SelectPortalContainerContext.Provider value={portal}>
        {content}
      </SelectPortalContainerContext.Provider>
    </Modal>
  );
}
