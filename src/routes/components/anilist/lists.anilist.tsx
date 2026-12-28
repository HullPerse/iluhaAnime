import { useCallback } from "react";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { STATUS_SHRINK_CLASS } from "@/config/anilist/statuses.config";
import { useI18n } from "@/hooks/i18n.hook";
import { usePagedRow } from "@/hooks/paged.row.hook";
import { shrinkLevelFor } from "@/lib/core/anilist/status.utils";

function AniListListsRow({
  tabs,
  activeTab,
  onChange,
  label,
  leadingAction,
}: {
  tabs: readonly { id: string; label: string; color?: string | null }[];
  activeTab: string;
  onChange: (id: string) => void;
  label?: string;
  leadingAction?: ReactNode;
}) {
  const { t } = useI18n();
  const activeIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === activeTab),
  );
  const { rowRef, start, end, stepPage } = usePagedRow(tabs.length, activeIndex);
  const visible = tabs.slice(start, end);

  const handleStepPage = useCallback<() => void>(() => stepPage(-1), [stepPage]);
  const handleClick = useCallback<() => void>(() => stepPage(1), [stepPage]);

  return (
    <div
      className="windows95-active-border bg-primary flex items-center gap-1 p-1"
      role="group"
      aria-label={label ?? t("anilist.lists.title")}
    >
      {leadingAction}
      <Button
        size="icon"
        className="size-6 shrink-0"
        hint={t("common.previous")}
        onClick={handleStepPage}
      >
        <ChevronLeft className="size-4" />
      </Button>
      <div ref={rowRef} className="flex min-w-0 flex-1 gap-1 overflow-hidden">
        {visible.map((tab) => (
          <Button
            key={tab.id}
            variant={activeTab === tab.id ? "outline" : "default"}
            className="h-6 w-33 shrink-0 px-1"
            aria-current={activeTab === tab.id ? true : undefined}
            onClick={() => onChange(tab.id)}
          >
            {tab.color && (
              <span
                className="windows95-border inline-block size-2.5 shrink-0"
                style={{ backgroundColor: tab.color }}
                aria-hidden
              />
            )}
            <span
              className={`min-w-0 flex-1 truncate ${STATUS_SHRINK_CLASS[shrinkLevelFor(tab.label)]}`}
            >
              {tab.label}
            </span>
          </Button>
        ))}
      </div>
      <Button size="icon" className="size-6 shrink-0" hint={t("common.next")} onClick={handleClick}>
        <ChevronRight className="size-4" />
      </Button>
    </div>
  );
}

export default AniListListsRow;
