import { useKeybindsSettings } from "@/hooks/settings/keybinds.hook";

import { KeybindsCapture } from "@/routes/components/settings/keybinds/capture.keybinds";
import { KeybindEditor } from "@/routes/components/settings/keybinds/editor.keybinds";
import { KeybindsTable } from "@/routes/components/settings/keybinds/table.keybinds";
import { KeybindsToolbar } from "@/routes/components/settings/keybinds/toolbar.keybinds";

export function SettingsKeybinds({ expandedSectionIds }: { expandedSectionIds?: Set<string> }) {
  const {
    query,
    setQuery,
    scope,
    setScope,
    options,
    capturing,
    setCapturing,
    captured,
    setCaptured,
    showConflicts,
    setShowConflicts,
    conflictCount,
    overriddenCount,
    visibleGroups,
    collapsed,
    toggleCollapsed,
    getScopeLabel,
    selectedId,
    setSelectedId,
    setEditingId,
    editingRow,
    closeEditor,
    descriptions,
    resetRow,
    visibleTotal,
    conflict,
    setPreview,
    saveOverride,
  } = useKeybindsSettings(expandedSectionIds);

  return (
    <div className="flex flex-col gap-1">
      <KeybindsToolbar
        query={query}
        setQuery={setQuery}
        capturing={capturing}
        captured={captured}
        setCapturing={setCapturing}
        setCaptured={setCaptured}
        scope={scope}
        setScope={setScope}
        options={options}
        showConflicts={showConflicts}
        setShowConflicts={setShowConflicts}
        conflictCount={conflictCount}
        overriddenCount={overriddenCount}
      />
      <KeybindsCapture
        capturing={capturing}
        captured={captured}
        setCapturing={setCapturing}
        setCaptured={setCaptured}
      />
      <KeybindsTable
        visibleGroups={visibleGroups}
        collapsed={collapsed}
        toggleCollapsed={toggleCollapsed}
        getScopeLabel={getScopeLabel}
        setSelectedId={setSelectedId}
        setEditingId={setEditingId}
        selectedId={selectedId}
        descriptions={descriptions}
        resetRow={resetRow}
        visibleTotal={visibleTotal}
      />
      <KeybindEditor
        editingRow={editingRow}
        closeEditor={closeEditor}
        descriptions={descriptions}
        conflict={conflict}
        setPreview={setPreview}
        saveOverride={saveOverride}
        resetRow={resetRow}
      />
    </div>
  );
}
