import { useState } from "react";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import {
  numericInputStep,
  scoreFormatMax,
  validateScoreInput,
} from "@/lib/anilist/anilistScore.utils";
import type { AniListEntry } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilistScore";
import type { MenuEditor, MenuEntryChange } from "@/types/anilist/mediaMenu";

const editorLabels = {
  progress: "anilist.menu.progress.set",
  progressVolumes: "anilist.menu.volumes",
  score: "anilist.menu.score.set",
} as const;

export function MenuValueEditor({
  field,
  entry,
  format,
  total,
  volumes,
  disabled,
  onClose,
  onSave,
}: {
  field: MenuEditor;
  entry?: AniListEntry;
  format: AnilistScoreFormat;
  total: number | null;
  volumes?: number | null;
  disabled: boolean;
  onClose: () => void;
  onSave: (patch: MenuEntryChange) => void;
}) {
  const { t } = useI18n();
  const initial = field === "progressVolumes" ? entry?.progress_volumes : entry?.[field];
  const [value, setValue] = useState(String(initial ?? 0));
  const scoreCheck = validateScoreInput(value, format);
  const progressMax =
    field === "progressVolumes" ? (volumes ?? entry?.media.volumes ?? 9999) : (total ?? 9999);
  const numeric = Number(value);
  const score = field === "score";
  const valid = score
    ? scoreCheck.error === null
    : value.trim() !== "" && Number.isInteger(numeric) && numeric >= 0 && numeric <= progressMax;

  return (
    <Modal header={t(editorLabels[field])} onClose={onClose} width="xs">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();

          if (!valid || disabled) return;
          onSave({ [field]: score ? (scoreCheck.value ?? 0) : numeric });
          onClose();
        }}
      >
        <Input
          autoFocus
          type="number"
          min={0}
          max={score ? scoreFormatMax(format) : progressMax}
          step={score ? numericInputStep(format) : "1"}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-label={t("anilist.menu.value")}
        />
        <Button type="submit" disabled={!valid || disabled}>
          {t("anilist.controls.save")}
        </Button>
      </form>
    </Modal>
  );
}
