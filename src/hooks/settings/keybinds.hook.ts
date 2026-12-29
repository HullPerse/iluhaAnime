import { useMemo, useState } from "react";

import { KEYBIND_SCOPES } from "@/config/settings/keybind.scopes.config";
import { useI18n } from "@/hooks/i18n.hook";
import { chordIdentity } from "@/lib/core/hotkeys/chord.hotkeys.utils";
import { resolveKeybinds } from "@/lib/search/resolve.hotkeys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { createMatch } from "@hullperse/hp_utils/match";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { KeybindScope } from "@/types/core/manifest";
import type { ResolvedKeybind } from "@/types/search/resolve.hotkeys";
import type { ScopeFilter } from "@/types/ui/keybind.scope";
import type {
  KeybindConflict,
  KeybindGroup,
  KeybindPreview,
  ScopeOption,
} from "@/types/ui/settings/keybinds";

export function useKeybindsSettings(expandedSectionIds?: Set<string>) {
  const { t } = useI18n();
  const [query, setQuery] = useState<string>("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [capturing, setCapturing] = useState<boolean>(false);
  const [captured, setCaptured] = useState<string | null>(null);
  const [preview, setPreview] = useState<KeybindPreview | null>(null);
  const [showConflicts, setShowConflicts] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const shouldExpandAll = expandedSectionIds?.has("keybinds.list") === true;
  const [collapsed, setCollapsed] = useState<ReadonlySet<KeybindScope>>(
    shouldExpandAll ? new Set() : new Set(),
  );
  const overrides = useCell(settingsAtoms.keybindOverrides);

  const getScopeLabel = useMemo<(scope: KeybindScope) => string>(
    () =>
      createMatch<KeybindScope>().exhaustive<Record<KeybindScope, string>>({
        global: t("settings.keybinds.scope.global"),
        settings: t("settings.keybinds.scope.settings"),
        player: t("settings.keybinds.scope.player"),
        "manga-reader": t("settings.keybinds.scope.manga-reader"),
        vim: t("settings.keybinds.scope.vim"),
        find: t("settings.keybinds.scope.find"),
        menu: t("settings.keybinds.scope.menu"),
        tree: t("settings.keybinds.scope.tree"),
      }),
    [t],
  );

  const options = useMemo<ScopeOption[]>(
    () => [
      { value: "all", label: t("settings.keybinds.scope.all") },
      ...KEYBIND_SCOPES.map((entry) => ({ value: entry, label: getScopeLabel(entry) })),
    ],
    [t, getScopeLabel],
  );

  const rows = useMemo<ResolvedKeybind[]>(() => resolveKeybinds(overrides), [overrides]);
  const descriptions = useMemo<Map<string, string>>(() => {
    const map = new Map<string, string>();

    for (const row of rows) map.set(row.entry.id, t(row.entry.description));

    return map;
  }, [rows, t]);

  const groups = useMemo<KeybindGroup[]>(() => {
    const needle = query.trim().toLowerCase();
    const wanted = captured ? chordIdentity(captured) : null;
    const matches = (row: ResolvedKeybind) =>
      row.entry.scope === (scope === "all" ? row.entry.scope : scope) &&
      (needle === "" ||
        `${row.entry.id} ${descriptions.get(row.entry.id) ?? ""} ${row.activeChord ?? ""}`
          .toLowerCase()
          .includes(needle)) &&
      (wanted === null || (row.activeChord !== null && chordIdentity(row.activeChord) === wanted));
    const byScope = new Map<KeybindScope, ResolvedKeybind[]>();

    for (const row of rows) {
      if (!matches(row)) continue;
      const list = byScope.get(row.entry.scope) ?? [];
      list.push(row);
      byScope.set(row.entry.scope, list);
    }

    return KEYBIND_SCOPES.map((entry) => ({
      scope: entry,
      rows: byScope.get(entry) ?? [],
    })).filter((group) => group.rows.length > 0);
  }, [rows, descriptions, query, scope, captured]);

  const overriddenCount = Object.keys(overrides).length;
  const conflictCount = rows.filter((row) => row.shadowedBy !== null).length;
  const visibleGroups = showConflicts
    ? groups
        .map((group) => ({ ...group, rows: group.rows.filter((row) => row.shadowedBy !== null) }))
        .filter((group) => group.rows.length > 0)
    : groups;
  const visibleTotal = visibleGroups.reduce((sum, group) => sum + group.rows.length, 0);

  const previewConflict = useMemo<KeybindConflict | null>(() => {
    if (!preview) return null;
    const tentative = resolveKeybinds({ ...overrides, [preview.forId]: preview.chord });
    const loser = tentative.find((row) => row.shadowedBy === preview.forId);

    if (!loser) return null;

    return {
      name: descriptions.get(loser.entry.id) ?? loser.entry.id,
      scope: getScopeLabel(loser.entry.scope),
    };
  }, [overrides, preview, descriptions, getScopeLabel]);

  const toggleCollapsed = (scope: KeybindScope): void =>
    setCollapsed((prev) => toggleScope(prev, scope));

  const closeEditor = (id: string): void => {
    setEditingId(null);
    setPreview(null);
    focusRowButton(id);
  };

  const editingRow = editingId ? (rows.find((row) => row.entry.id === editingId) ?? null) : null;

  const conflict = preview?.forId === editingRow?.entry.id ? previewConflict : null;

  const saveOverride = (id: string, chord: string | null): void => {
    const next = { ...overrides };

    if (chord === null) next[id] = null;
    else next[id] = chord;
    patchSettings({ keybindOverrides: next });
    closeEditor(id);
  };

  const resetRow = (id: string): void => {
    if (!(id in overrides)) return;
    const next = { ...overrides };
    delete next[id];
    patchSettings({ keybindOverrides: next });
    focusRowButton(id);
  };

  return {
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
  };
}

function toggleScope(
  prev: ReadonlySet<KeybindScope>,
  scope: KeybindScope,
): ReadonlySet<KeybindScope> {
  const next = new Set(prev);

  if (next.has(scope)) next.delete(scope);
  else next.add(scope);

  return next;
}

function focusRowButton(id: string): void {
  document.querySelector<HTMLElement>(`[data-keybind-edit="${CSS.escape(id)}"]`)?.focus();
}
