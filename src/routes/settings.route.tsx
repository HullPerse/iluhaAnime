import { ListFilter, ListFilterPlus } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { createMatch } from "@hullperse/hp_utils/match";
import { Button } from "@/components/ui/button.component";
import { SETTINGS_TAB_GROUPS, SETTINGS_TAB_KEYS } from "@/config/settings/tabs.config";
import { useChangedOptsKeys } from "@/hooks/settings.changed.keys.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { flashTarget } from "@/lib/core/ui/flash.utils";
import { getLastSettingsTab, setLastSettingsTab } from "@/lib/ui/settings.tab.utils";
import { ignoreTabCycle, stepTabId } from "@/lib/ui/tabs.hotkeys.utils";

import { searchSettingsFind } from "@/lib/core/search/find.utils";
import { sectionSettingKeys } from "@/lib/core/system/reset.utils";
import type { SettingsFindHit, SettingsFindTab } from "@/types/core/find";
import { useCell } from "@hullperse/hp_utils/react";
import { settingsAtoms } from "@/store/settings.store";
import { settingsRoute } from "@/routes/__root.defs";
import { SettingsChangelog } from "@/routes/components/settings/changelog.settings";
import { FindBox } from "@/routes/components/settings/find.box.settings";
import { FindResults } from "@/routes/components/settings/find.results.settings";
import SettingsGeneral from "@/routes/components/settings/general.settings";
import { SettingsKeybinds } from "@/routes/components/settings/keybinds.settings";
import SettingsNotifications from "@/routes/components/settings/notifications.settings";
import SettingsSearch from "@/routes/components/settings/search.settings";
import SettingsDiagnostics from "@/routes/components/settings/diagnostics.settings";
import SettingsProxy from "@/routes/components/settings/proxy.settings";
import { SettingsSummary } from "@/routes/components/settings/summary.settings";
import SettingsZapret from "@/routes/components/settings/zapret.settings";
import SettingsTheme from "@/routes/components/settings/theme.settings";
import SettingsTorrent from "@/routes/components/settings/torrent.settings";
import type { TranslationKey } from "@/types/core/i18n";
import type { SettingsTab } from "@/types/ui/settings";

const FIND_LIST_ID = "settings-find-listbox";
const TAB_TITLE_KEYS = new Map<SettingsTab, TranslationKey>(
  SETTINGS_TAB_KEYS.map((entry) => [entry.id, entry.key]),
);

function SettingsRoute() {
  const {
    t,
    activeTab,
    section,
    findQuery,
    findOpen,
    findActive,
    setFindActive,
    flashRequest,
    setFlashRequest,
    expandedSectionIds,
    changedOnly,
    setChangedOnly,
    changedKeys,
    contentRef,
    findInputRef,
    trimmedQuery,
    findHits,
    findCounts,
    navGroups,
    navTabs,
    tabContentRef,
    handleFindChange,
    handleFindJump,
    handleJumpSelected,
    handleTabSelect,
  } = useLogicPart1();
  useResolvedHotkeys<"tab-prev" | "tab-next">(
    [
      { id: "tab-prev", chord: "Shift+BracketLeft", repeat: "once", keybindId: "tab.prev" },
      { id: "tab-next", chord: "Shift+BracketRight", repeat: "once", keybindId: "tab.next" },
    ],
    {
      ignore: (event) => ignoreTabCycle(event),
      onAction: (id) => {
        const next = stepTabId(navTabs, activeTab, id === "tab-next" ? 1 : -1);

        if (next) handleTabSelect(next);
      },
    },
  );

  useEffect(() => {
    if (findOpen) contentRef.current?.scrollTo({ top: 0 });
  }, [findOpen, contentRef]);

  useEffect(() => {
    const content = contentRef.current;

    if (!content || findOpen) return;
    const matched = new Set(
      trimmedQuery.length === 0
        ? []
        : findHits.filter((hit) => hit.entry.tab === activeTab).map((hit) => hit.entry.sectionId),
    );

    for (const section of content.querySelectorAll("[data-find-section]")) {
      if (!(section instanceof HTMLElement)) continue;
      const id = section.dataset.findSection;
      section.classList.toggle("target-marked", Boolean(id && matched.has(id)));
    }
  }, [activeTab, findOpen, findHits, trimmedQuery, contentRef]);

  useEffect(() => {
    const panel = contentRef.current?.querySelector(`[data-active-tab="${CSS.escape(activeTab)}"]`);

    if (!(panel instanceof HTMLElement) || findOpen) return;

    for (const section of panel.querySelectorAll("[data-find-section]")) {
      if (!(section instanceof HTMLElement)) continue;
      const id = section.dataset.findSection;
      const keys = id === undefined ? [] : sectionSettingKeys(id);
      section.hidden =
        changedOnly &&
        changedKeys.size > 0 &&
        keys.length > 0 &&
        !keys.some((key) => changedKeys.has(key));
    }
  }, [activeTab, changedKeys, changedOnly, findOpen, contentRef]);

  useEffect(() => {
    if (section === undefined) return;
    setFlashRequest({ sectionId: section });
  }, [section, setFlashRequest]);

  useEffect(() => {
    const panel = contentRef.current?.querySelector(`[data-active-tab="${CSS.escape(activeTab)}"]`);

    if (!(panel instanceof HTMLElement) || findOpen || flashRequest === null) return;
    const target = panel.querySelector(
      `[data-find-section="${CSS.escape(flashRequest.sectionId)}"]`,
    );

    if (!(target instanceof HTMLElement)) return;
    target.scrollIntoView({ block: "start" });

    return flashTarget(target);
  }, [activeTab, findOpen, flashRequest, contentRef]);

  const getSettingsContent = createMatch<SettingsTab>().exhaustive<Record<SettingsTab, ReactNode>>({
    general: <SettingsGeneral />,
    notifications: <SettingsNotifications />,
    torrent: <SettingsTorrent />,
    proxy: <SettingsProxy />,
    zapret: <SettingsZapret />,
    diagnostics: <SettingsDiagnostics />,
    search: <SettingsSearch />,
    theme: <SettingsTheme />,
    keybinds: <SettingsKeybinds expandedSectionIds={expandedSectionIds} />,
    changelog: <SettingsChangelog />,
  });

  const handleSetChangedOnly = useCallback<() => void>(
    () => setChangedOnly((prev) => !prev),
    [setChangedOnly],
  );

  return (
    <div className="flex h-full flex-row gap-1">
      <renderParts.part1
        t={t}
        navGroups={navGroups}
        activeTab={activeTab}
        handleTabSelect={handleTabSelect}
        findCounts={findCounts}
      />
      <renderParts.part2
        contentRef={contentRef}
        findQuery={findQuery}
        handleFindChange={handleFindChange}
        handleJumpSelected={handleJumpSelected}
        findHits={findHits}
        findActive={findActive}
        setFindActive={setFindActive}
        findInputRef={findInputRef}
        changedKeys={changedKeys}
        changedOnly={changedOnly}
        t={t}
        handleSetChangedOnly={handleSetChangedOnly}
        findOpen={findOpen}
        tabContentRef={tabContentRef}
        activeTab={activeTab}
        getSettingsContent={getSettingsContent}
        handleFindJump={handleFindJump}
        handleTabSelect={handleTabSelect}
      />
    </div>
  );
}

export default SettingsRoute;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  navGroups,
  activeTab,
  handleTabSelect,
  findCounts,
}: {
  t: ReturnType<typeof useI18n>["t"];
  navGroups: import("@/types/ui/settings").SettingsTabGroup[];
  activeTab:
    | "changelog"
    | "diagnostics"
    | "general"
    | "keybinds"
    | "notifications"
    | "proxy"
    | "search"
    | "theme"
    | "torrent"
    | "zapret";
  handleTabSelect: (tab: import("@/types/ui/settings").SettingsTab) => void;
  findCounts: Map<import("@/types/core/find").SettingsFindTab, number>;
}) {
  return (
    <nav
      aria-label={t("common.sections")}
      className="windows95-border bg-field flex w-44 shrink-0 scrollbar-gutter-stable flex-col gap-1 overflow-y-auto p-1"
    >
      {navGroups.map((group) => {
        const groupActive = group.tabs.includes(activeTab);

        return (
          <div key={group.id} className="flex flex-col gap-0.5">
            <Button
              className={
                groupActive
                  ? "bg-secondary flex w-full justify-start text-xs font-bold text-white"
                  : "flex w-full justify-start text-xs"
              }
              disabled={groupActive}
              onClick={() => {
                const first = group.tabs[0];

                if (first !== undefined && !groupActive) handleTabSelect(first);
              }}
            >
              <span className="min-w-0 flex-1 truncate text-left">{t(group.titleKey)}</span>
            </Button>
            {groupActive && (
              <div className="border-muted ml-2 flex flex-col gap-0.5 border-l pl-1.5">
                {group.tabs.map((tabId) => {
                  const active = activeTab === tabId;

                  return (
                    <Button
                      key={tabId}
                      className={
                        active
                          ? "bg-highlight flex w-full justify-start border-transparent text-xs text-white"
                          : "flex w-full justify-start text-xs"
                      }
                      aria-current={active && "page"}
                      onClick={() => handleTabSelect(tabId)}
                      disabled={active}
                    >
                      <span className="min-w-0 flex-1 truncate text-left">
                        {t(TAB_TITLE_KEYS.get(tabId) ?? "settings.general")}
                      </span>
                      {(findCounts.get(tabId as SettingsFindTab) ?? 0) > 0 && (
                        <span
                          className={
                            active
                              ? "ml-1 shrink-0 px-1 text-xs text-white tabular-nums"
                              : "bg-highlight ml-1 shrink-0 px-1 text-xs text-white tabular-nums"
                          }
                        >
                          {findCounts.get(tabId as SettingsFindTab)}
                        </span>
                      )}
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function renderPart2({
  contentRef,
  findQuery,
  handleFindChange,
  handleJumpSelected,
  findHits,
  findActive,
  setFindActive,
  findInputRef,
  changedKeys,
  changedOnly,
  t,
  handleSetChangedOnly,
  findOpen,
  tabContentRef,
  activeTab,
  getSettingsContent,
  handleFindJump,
  handleTabSelect,
}: {
  contentRef: React.RefObject<HTMLDivElement | null>;
  findQuery: string;
  handleFindChange: (value: string) => void;
  handleJumpSelected: () => void;
  findHits: import("@/types/core/find").SettingsFindHit[];
  findActive: number;
  setFindActive: React.Dispatch<React.SetStateAction<number>>;
  findInputRef: React.RefObject<HTMLInputElement | null>;
  changedKeys: ReadonlySet<string>;
  changedOnly: boolean;
  t: ReturnType<typeof useI18n>["t"];
  handleSetChangedOnly: () => void;
  findOpen: boolean;
  tabContentRef: React.RefObject<HTMLDivElement | null>;
  activeTab:
    | "changelog"
    | "diagnostics"
    | "general"
    | "keybinds"
    | "notifications"
    | "proxy"
    | "search"
    | "theme"
    | "torrent"
    | "zapret";
  getSettingsContent: (tab: import("@/types/ui/settings").SettingsTab) => React.ReactNode;
  handleFindJump: (hit: import("@/types/core/find").SettingsFindHit) => void;
  handleTabSelect: (tab: import("@/types/ui/settings").SettingsTab) => void;
}) {
  return (
    <>
      <div
        ref={contentRef}
        data-scroll-root
        className="windows95-border bg-primary min-h-0 min-w-0 flex-1 scrollbar-gutter-stable overflow-auto p-1"
      >
        <div className="bg-primary sticky -top-1 z-(--z-panel) -mx-1 px-1 pt-1 pb-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-48 flex-1">
              <FindBox
                value={findQuery}
                onChange={handleFindChange}
                onJumpSelected={handleJumpSelected}
                optionCount={findHits.length}
                activeIndex={findActive}
                onActiveChange={setFindActive}
                listId={FIND_LIST_ID}
                inputRef={findInputRef}
              />
            </div>
            {changedKeys.size > 0 && (
              <Button
                variant={changedOnly ? "default" : "secondary"}
                className="size-6 p-0"
                aria-pressed={changedOnly}
                aria-label={t("settings.changed.only")}
                title={t("settings.changed.only")}
                onClick={handleSetChangedOnly}
              >
                {changedOnly ? (
                  <ListFilter className="size-4" />
                ) : (
                  <ListFilterPlus className="size-4" />
                )}
              </Button>
            )}
            <span className="text-hint windows95-text text-xs">{t("settings.autosave")}</span>
          </div>
        </div>
        <div hidden={findOpen} ref={tabContentRef} data-active-tab={activeTab}>
          {getSettingsContent(activeTab)}
        </div>
        {findOpen && (
          <FindResults
            hits={findHits}
            activeIndex={findActive}
            onActiveChange={setFindActive}
            onJump={handleFindJump}
            listId={FIND_LIST_ID}
          />
        )}
      </div>
      <div className="hidden lg:flex">
        <SettingsSummary onJump={handleTabSelect} />
      </div>
    </>
  );
}

function useLogicPart1() {
  const { t } = useI18n();
  const animateTabSwitch = useCell(settingsAtoms.animateTabSwitch);
  const navigate = settingsRoute.useNavigate();
  const search = settingsRoute.useSearch();
  const activeTab = search.tab;
  const section = search.section;
  const [findQuery, setFindQuery] = useState<string>("");
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [findActive, setFindActive] = useState<number>(0);
  const [flashRequest, setFlashRequest] = useState<{ sectionId: string } | null>(null);
  const [expandedSectionIds, setExpandedSectionIds] = useState<Set<string>>(new Set());
  const [changedOnly, setChangedOnly] = useState<boolean>(false);
  const changedKeys = useChangedOptsKeys();
  const contentRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(findQuery);
  const trimmedQuery = findQuery.trim();
  const findHits = useMemo<SettingsFindHit[]>(
    () => searchSettingsFind(deferredQuery),
    [deferredQuery],
  );
  const findCounts = useMemo<Map<SettingsFindTab, number>>(() => {
    const counts = new Map<SettingsFindTab, number>();

    if (trimmedQuery.length === 0) return counts;

    for (const hit of findHits) {
      counts.set(hit.entry.tab, (counts.get(hit.entry.tab) ?? 0) + 1);
    }

    return counts;
  }, [findHits, trimmedQuery]);
  const navGroups = useMemo<import("@/types/ui/settings").SettingsTabGroup[]>(
    () => SETTINGS_TAB_GROUPS.filter((group) => group.tabs.length > 0),
    [],
  );
  const navTabs = useMemo<SettingsTab[]>(
    () => navGroups.flatMap((group) => group.tabs),
    [navGroups],
  );
  const tabContentRef = useRef<HTMLDivElement>(null);
  const prevTabRef = useRef<SettingsTab | null>(null);
  useEffect(() => {
    if (!animateTabSwitch || tabContentRef.current === null) return;

    if (prevTabRef.current !== null && prevTabRef.current !== activeTab) {
      tabContentRef.current.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 150,
        easing: "ease-out",
      });
    }

    prevTabRef.current = activeTab;
  }, [activeTab, animateTabSwitch]);
  const handleFindChange = (value: string) => {
    setFindQuery(value);
    setFindOpen(value.trim().length > 0);
    setFindActive(0);
  };

  const handleFindJump = (hit: SettingsFindHit) => {
    navigate({
      search: (prev) => ({
        ...prev,
        tab: hit.entry.tab,
        probe: undefined,
        section: undefined,
      }),
    });
    setFindOpen(false);
    setFlashRequest({ sectionId: hit.entry.sectionId });
    setExpandedSectionIds((prev) => new Set(prev).add(hit.entry.sectionId));
  };

  const handleJumpSelected = () => {
    const hit = findHits[findActive] ?? findHits[0];

    if (hit) handleFindJump(hit);
  };

  const handleTabSelect = (tab: SettingsTab) => {
    setLastSettingsTab(tab);
    navigate({ search: (prev) => ({ ...prev, tab, probe: undefined, section: undefined }) });
    setFindOpen(false);
  };

  useEffect(() => {
    const content = contentRef.current;

    if (!content) return;
    const panel = content.querySelector(`[data-active-tab="${CSS.escape(activeTab)}"]`);

    if (panel instanceof HTMLElement) content.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    if (getLastSettingsTab() === null) setLastSettingsTab(activeTab);
  }, [activeTab]);

  useResolvedHotkeys<"focus-find">(
    [{ id: "focus-find", chord: "ctrl+KeyK", repeat: "once", keybindId: "focus.main" }],
    {
      onAction: () => findInputRef.current?.focus(),
    },
  );

  return {
    t,
    activeTab,
    section,
    findQuery,
    findOpen,
    findActive,
    setFindActive,
    flashRequest,
    setFlashRequest,
    expandedSectionIds,
    changedOnly,
    setChangedOnly,
    changedKeys,
    contentRef,
    findInputRef,
    trimmedQuery,
    findHits,
    findCounts,
    navGroups,
    navTabs,
    tabContentRef,
    handleFindChange,
    handleFindJump,
    handleJumpSelected,
    handleTabSelect,
  };
}
