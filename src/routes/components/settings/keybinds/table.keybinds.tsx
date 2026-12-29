import type { Dispatch, SetStateAction } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import type { KeybindScope } from "@/types/core/manifest";
import type { KeybindGroup } from "@/types/ui/settings/keybinds";

import { KeybindsEmpty } from "@/routes/components/settings/keybinds/empty.keybinds";
import { KeybindsHeader } from "@/routes/components/settings/keybinds/header.keybinds";
import { KeybindsList } from "@/routes/components/settings/keybinds/list.keybinds";

export function KeybindsTable({
  visibleGroups,
  collapsed,
  toggleCollapsed,
  getScopeLabel,
  setSelectedId,
  setEditingId,
  selectedId,
  descriptions,
  resetRow,
  visibleTotal,
}: {
  visibleGroups: KeybindGroup[];
  collapsed: ReadonlySet<KeybindScope>;
  toggleCollapsed: (scope: KeybindScope) => void;
  getScopeLabel: (scope: KeybindScope) => string;
  setSelectedId: Dispatch<SetStateAction<string | null>>;
  setEditingId: Dispatch<SetStateAction<string | null>>;
  selectedId: string | null;
  descriptions: Map<string, string>;
  resetRow: (id: string) => void;
  visibleTotal: number;
}) {
  const { t } = useI18n();

  return (
    <div
      role="grid"
      aria-label={t("settings.keybinds")}
      data-find-section="list"
      className="windows95-border bg-field flex flex-col overflow-hidden"
    >
      <KeybindsHeader />
      <KeybindsList
        visibleGroups={visibleGroups}
        collapsed={collapsed}
        toggleCollapsed={toggleCollapsed}
        getScopeLabel={getScopeLabel}
        setSelectedId={setSelectedId}
        setEditingId={setEditingId}
        selectedId={selectedId}
        descriptions={descriptions}
        resetRow={resetRow}
      />
      <KeybindsEmpty visibleTotal={visibleTotal} />
    </div>
  );
}
