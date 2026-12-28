import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { cn } from "cn";
import { useEffect, useRef } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { SETTINGS_FIND_TAB_ORDER, SETTINGS_FIND_TAB_TITLES } from "@/config/settings/find.config";
import { findHitLabel, findHitRanges, findSectionTitleKey } from "@/lib/core/search/find.utils";
import type { SettingsFindHit } from "@/types/core/find";

import { FindMarkedText } from "./find.results/marked.text.find.results";
import { Button } from "@/components/ui/button.component";

const handlePreventDefault: (
  e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>,
) => void = (e) => e.preventDefault();

export function FindResults({
  hits,
  activeIndex,
  onActiveChange,
  onJump,
  listId,
}: {
  hits: readonly SettingsFindHit[];
  activeIndex: number;
  onActiveChange: (index: number) => void;
  onJump: (hit: SettingsFindHit) => void;
  listId: string;
}) {
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  if (hits.length === 0) {
    return <p className="text-hint windows95-text p-2 text-xs">{t("common.no.results")}</p>;
  }

  let rowIndex = -1;

  return (
    <div className="flex flex-col gap-1">
      <p className="windows95-text text-hint px-1 text-xs" role="status">
        {t("settings.find.results", { count: hits.length })}
      </p>
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        tabIndex={-1}
        aria-label={t("settings.find.placeholder")}
        className="flex flex-col gap-2"
      >
        {SETTINGS_FIND_TAB_ORDER.map((tab) => {
          const tabHits = hits.filter((hit) => hit.entry.tab === tab);

          if (tabHits.length === 0) return null;

          return (
            <section key={tab} className="ui-panel">
              <div className="ui-titlebar">
                <span className="text-title-text font-bold">
                  {t(SETTINGS_FIND_TAB_TITLES[tab])}
                </span>
                <span className="text-title-text text-xs">({tabHits.length})</span>
              </div>
              <div className="flex flex-col gap-0.5 p-1">
                {tabHits.map((hit) => {
                  rowIndex += 1;
                  const index = rowIndex;
                  const active = index === activeIndex;
                  const sectionTitleKey = findSectionTitleKey(hit.entry.sectionId);

                  return (
                    <Button
                      variant="bare"
                      size="none"
                      key={`${hit.entry.kind}:${hit.entry.key}`}
                      role="option"
                      id={`${listId}-${index}`}
                      data-index={index}
                      tabIndex={-1}
                      aria-selected={active}
                      onMouseDown={handlePreventDefault}
                      onMouseEnter={() => onActiveChange(index)}
                      onClick={() => onJump(hit)}
                      className={cn(
                        "windows95-text focus-visible:outline-text block w-full cursor-pointer px-1.5 py-1 text-left text-xs focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted",
                        active
                          ? "bg-highlight text-white"
                          : "text-text hover:bg-highlight hover:text-white",
                      )}
                    >
                      <span className="block">
                        <FindMarkedText
                          text={findHitLabel(hit)}
                          ranges={findHitRanges(hit)}
                          active={active}
                        />
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 flex items-center gap-1 text-xs",
                          active ? "text-white" : "text-hint",
                        )}
                      >
                        {hit.entry.kind === "setting" && sectionTitleKey
                          ? `${t(SETTINGS_FIND_TAB_TITLES[tab])} / ${t(sectionTitleKey)}`
                          : t(SETTINGS_FIND_TAB_TITLES[tab])}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
