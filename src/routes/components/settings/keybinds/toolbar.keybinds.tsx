import type { Dispatch, SetStateAction } from "react";
import { Keyboard, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import Select from "@/components/ui/select.component";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";
import type { ScopeFilter } from "@/types/ui/keybind.scope";
import type { ScopeOption } from "@/types/ui/settings/keybinds";

export function KeybindsToolbar({
  query,
  setQuery,
  capturing,
  captured,
  setCapturing,
  setCaptured,
  scope,
  setScope,
  options,
  showConflicts,
  setShowConflicts,
  conflictCount,
  overriddenCount,
}: {
  query: string;
  setQuery: Dispatch<SetStateAction<string>>;
  capturing: boolean;
  captured: string | null;
  setCapturing: Dispatch<SetStateAction<boolean>>;
  setCaptured: Dispatch<SetStateAction<string | null>>;
  scope: ScopeFilter;
  setScope: Dispatch<SetStateAction<ScopeFilter>>;
  options: ScopeOption[];
  showConflicts: boolean;
  setShowConflicts: Dispatch<SetStateAction<boolean>>;
  conflictCount: number;
  overriddenCount: number;
}) {
  const { t } = useI18n();

  return (
    <div className="ui-panel bg-primary sticky -top-1 z-(--z-panel) flex gap-1 p-1">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("settings.keybinds.search")}
        aria-label={t("settings.keybinds.search")}
        className="min-w-0 flex-1"
      />
      <Button
        size="icon"
        variant={capturing || captured ? "secondary" : "default"}
        hint={t("settings.keybinds.capture")}
        aria-pressed={capturing || captured !== null}
        onClick={() => {
          setCapturing((value) => !value);
          setCaptured(null);
        }}
      >
        <Keyboard className="size-3.5" />
      </Button>
      <Select
        value={scope}
        onChange={(value) => setScope(value)}
        options={options}
        aria-label={t("settings.keybinds.scope")}
        className="w-32 shrink-0"
      />
      <span className="flex shrink-0 items-center gap-0.5">
        <Button
          size="icon"
          variant={showConflicts ? "secondary" : "default"}
          hint={t("settings.keybinds.conflicts.only")}
          aria-pressed={showConflicts}
          onClick={() => setShowConflicts((value) => !value)}
        >
          <TriangleAlert className="size-3.5" />
        </Button>
        {conflictCount > 0 && (
          <span className="bg-highlight px-1 text-xs text-white tabular-nums select-none">
            {conflictCount}
          </span>
        )}
      </span>
      <Button
        size="default"
        variant="secondary"
        disabled={overriddenCount === 0}
        title={t("settings.keybinds.reset.all")}
        onClick={() => patchSettings({ keybindOverrides: {} })}
      >
        {t("settings.keybinds.reset.all")}
      </Button>
    </div>
  );
}
