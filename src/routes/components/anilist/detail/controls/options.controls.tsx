import type { ChangeEvent, Dispatch, SetStateAction } from "react";

import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { DeleteListEntryButton } from "@/routes/components/anilist/detail/controls/delete.list.entry.button.controls";
import type { AniMedia } from "@/types/anilist/anilist";
import type { ListEntryDraft } from "@/types/anilist/list.entry";

function ControlOptions({
  t,
  editStarted,
  handleSetEditStarted,
  editCompleted,
  handleInputChange,
  editPrivate,
  handleCheckboxChange,
  editHidden,
  setEditHidden,
  setFlagsTouched,
  customLists,
  selectedCustomLists,
  setEditCustomLists,
  saveError,
  scoreInvalid,
  listEntry,
  anime,
  saving,
  onSaved,
  onClose,
  setSaveError,
  handleSave,
  statusMissing,
}: {
  t: ReturnType<typeof useI18n>["t"];
  editStarted: string;
  handleSetEditStarted: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editCompleted: string;
  handleInputChange: (e: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  editPrivate: boolean;
  handleCheckboxChange: (checked: boolean) => void;
  editHidden: boolean;
  setEditHidden: Dispatch<SetStateAction<boolean>>;
  setFlagsTouched: Dispatch<SetStateAction<boolean>>;
  customLists: string[] | undefined;
  selectedCustomLists: Set<string>;
  setEditCustomLists: Dispatch<SetStateAction<string[]>>;
  saveError: string;
  scoreInvalid: boolean;
  listEntry: ListEntryDraft | undefined;
  anime: AniMedia;
  saving: boolean;
  onSaved: (() => void) | undefined;
  onClose: (() => void) | undefined;
  setSaveError: Dispatch<SetStateAction<string>>;
  handleSave: () => Promise<void>;
  statusMissing: boolean;
}) {
  return (
    <>
      <div className="windows95-text flex flex-row items-center gap-2">
        <span className="w-20 shrink-0">{t("anilist.controls.started")}</span>
        <Input
          type="text"
          value={editStarted}
          placeholder="YYYY-MM-DD"
          onChange={handleSetEditStarted}
          aria-label={t("anilist.controls.started")}
          className="w-28 text-xs"
        />
        <span className="w-20 shrink-0">{t("anilist.controls.completed")}</span>
        <Input
          type="text"
          value={editCompleted}
          placeholder="YYYY-MM-DD"
          onChange={handleInputChange}
          aria-label={t("anilist.controls.completed")}
          className="w-28 text-xs"
        />
      </div>
      <div className="windows95-text flex flex-row items-center gap-4">
        <label className="flex cursor-pointer items-center gap-1 text-xs select-none">
          <Checkbox
            checked={editPrivate}
            onChange={handleCheckboxChange}
            aria-label={t("anilist.controls.private")}
          />
          <span>{t("anilist.controls.private")}</span>
        </label>
        <label className="flex cursor-pointer items-center gap-1 text-xs select-none">
          <Checkbox
            checked={editHidden}
            onChange={(checked) => {
              setEditHidden(checked);
              setFlagsTouched(true);
            }}
            aria-label={t("anilist.controls.hidden")}
          />
          <span>{t("anilist.controls.hidden")}</span>
        </label>
      </div>
      {(customLists ?? []).length > 0 && (
        <div className="windows95-text flex flex-row items-start gap-2">
          <span className="w-20 shrink-0 pt-1">{t("anilist.controls.custom.lists")}</span>
          <div className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
            {(customLists ?? []).map((name) => (
              <label
                key={name}
                className="flex cursor-pointer items-center gap-1 text-xs select-none"
              >
                <Checkbox
                  checked={selectedCustomLists.has(name)}
                  onChange={(checked) =>
                    setEditCustomLists((prev) =>
                      checked ? [...prev, name] : prev.filter((item) => item !== name),
                    )
                  }
                  aria-label={name}
                />
                <span className="truncate" title={name}>
                  {name}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      {saveError && !scoreInvalid && (
        <span className="text-destructive text-xs font-bold" role="alert">
          {saveError}
        </span>
      )}
      <div className="mt-0.5 flex flex-row justify-end gap-2">
        {listEntry !== undefined && (
          <DeleteListEntryButton
            animeId={anime.id}
            disabled={saving}
            onSaved={onSaved}
            onClose={onClose}
            onError={setSaveError}
          />
        )}
        <Button onClick={handleSave} loading={saving} disabled={statusMissing}>
          {t("anilist.controls.save")}
        </Button>
      </div>
    </>
  );
}

export default ControlOptions;
