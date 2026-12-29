import type { Dispatch, SetStateAction } from "react";
import { Pencil, RotateCcw, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { KeybindScope } from "@/types/core/manifest";
import type { KeybindGroup } from "@/types/ui/settings/keybinds";

import { BindingCell } from "@/routes/components/settings/keybinds/binding.keybinds";

export function KeybindsList({
  visibleGroups,
  collapsed,
  toggleCollapsed,
  getScopeLabel,
  setSelectedId,
  setEditingId,
  selectedId,
  descriptions,
  resetRow,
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
}) {
  const { t } = useI18n();

  return visibleGroups.map((group) => (
    <div key={group.scope}>
      <Button
        variant="bare"
        size="none"
        aria-expanded={!collapsed.has(group.scope)}
        onClick={() => toggleCollapsed(group.scope)}
        className="bg-surface border-muted hover:bg-surface flex w-full cursor-pointer items-center gap-1 border-y px-1 py-0.5 text-left"
      >
        <span className="windows95-active-border bg-primary text-text flex size-4 shrink-0 items-center justify-center text-xs leading-none select-none">
          {collapsed.has(group.scope) ? "+" : "−"}
        </span>
        <span className="windows95-text text-xs font-bold">{getScopeLabel(group.scope)}</span>
        <span className="bg-highlight px-1 text-xs text-white tabular-nums">
          {group.rows.length}
        </span>
      </Button>
      {collapsed.has(group.scope)
        ? null
        : group.rows.map((row) => (
            <div key={row.entry.id}>
              <div
                role="row"
                tabIndex={0}
                onClick={() => setSelectedId(row.entry.id)}
                onDoubleClick={() => setEditingId(row.entry.id)}
                className={`border-muted flex items-center gap-2 border-b px-1 py-0.5 last:border-b-0 ${
                  selectedId === row.entry.id
                    ? "bg-highlight [&_.text-hint]:text-white [&_.windows95-text]:text-white"
                    : "hover:bg-surface"
                }`}
              >
                <BindingCell row={row} scopeLabel={getScopeLabel(group.scope)} />
                <span
                  className="windows95-text min-w-0 flex-1 truncate text-xs"
                  role="cell"
                  title={descriptions.get(row.entry.id)}
                >
                  {descriptions.get(row.entry.id)}
                </span>
                {row.entry.mode === "vim" ? (
                  <span
                    role="cell"
                    className="bg-highlight w-10 shrink-0 px-0.5 text-center text-xs text-white select-none"
                  >
                    VIM
                  </span>
                ) : (
                  <span
                    role="cell"
                    className="text-hint w-10 shrink-0 text-center text-xs select-none"
                  >
                    BASE
                  </span>
                )}
                <span role="cell" className="flex w-14 shrink-0 items-center justify-end gap-0.5">
                  {row.shadowedBy && (
                    <TriangleAlert
                      className="text-destructive size-3.5 shrink-0"
                      aria-label={t("settings.keybinds.shadowed", {
                        name: descriptions.get(row.shadowedBy) ?? row.shadowedBy,
                      })}
                    />
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-5"
                    title={t("settings.keybinds.edit")}
                    aria-label={`edit ${row.entry.id}`}
                    data-keybind-edit={row.entry.id}
                    onClick={() => setEditingId(row.entry.id)}
                  >
                    <Pencil className="size-3" />
                  </Button>
                  {row.overridden && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-5"
                      title={t("settings.keybinds.reset.row")}
                      aria-label={`reset ${row.entry.id}`}
                      onClick={() => resetRow(row.entry.id)}
                    >
                      <RotateCcw className="size-3" />
                    </Button>
                  )}
                </span>
              </div>
            </div>
          ))}
    </div>
  ));
}
