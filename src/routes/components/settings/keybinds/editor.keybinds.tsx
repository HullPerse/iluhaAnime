import type { Dispatch, SetStateAction } from "react";

import { KeybindRecorder } from "@/components/shared/keyboard/record.keyboard";
import Modal from "@/components/shared/modal.component";
import { RESERVED_KEYBIND_CHORDS } from "@/config/settings/keybind.scopes.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { ResolvedKeybind } from "@/types/search/resolve.hotkeys";
import type { KeybindConflict, KeybindPreview } from "@/types/ui/settings/keybinds";

export function KeybindEditor({
  editingRow,
  closeEditor,
  descriptions,
  conflict,
  setPreview,
  saveOverride,
  resetRow,
}: {
  editingRow: ResolvedKeybind | null;
  closeEditor: (id: string) => void;
  descriptions: Map<string, string>;
  conflict: KeybindConflict | null;
  setPreview: Dispatch<SetStateAction<KeybindPreview | null>>;
  saveOverride: (id: string, chord: string | null) => void;
  resetRow: (id: string) => void;
}) {
  const { t } = useI18n();

  if (!editingRow) return null;

  return (
    <Modal
      header={t("settings.keybinds.record.title")}
      onClose={() => closeEditor(editingRow.entry.id)}
      className="w-[34rem]"
    >
      <KeybindRecorder
        currentChord={editingRow.activeChord}
        reservedChords={RESERVED_KEYBIND_CHORDS}
        canReset={editingRow.overridden}
        actionTitle={descriptions.get(editingRow.entry.id) ?? editingRow.entry.id}
        actionId={editingRow.entry.id}
        scope={editingRow.entry.scope}
        conflict={conflict}
        onPreview={(chord) => setPreview(chord ? { forId: editingRow.entry.id, chord } : null)}
        onCommit={(chord) => saveOverride(editingRow.entry.id, chord)}
        onReset={() => {
          resetRow(editingRow.entry.id);
          closeEditor(editingRow.entry.id);
        }}
        onCancel={() => closeEditor(editingRow.entry.id)}
      />
    </Modal>
  );
}
