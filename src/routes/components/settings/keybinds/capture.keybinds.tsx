import type { Dispatch, SetStateAction } from "react";
import { X } from "lucide-react";

import { ChordChips } from "@/components/shared/keyboard/chord.keyboard";
import { KeybindRecorder } from "@/components/shared/keyboard/record.keyboard";
import { Button } from "@/components/ui/button.component";
import { RESERVED_KEYBIND_CHORDS } from "@/config/settings/keybind.scopes.config";
import { useI18n } from "@/hooks/i18n.hook";

export function KeybindsCapture({
  capturing,
  captured,
  setCapturing,
  setCaptured,
}: {
  capturing: boolean;
  captured: string | null;
  setCapturing: Dispatch<SetStateAction<boolean>>;
  setCaptured: Dispatch<SetStateAction<string | null>>;
}) {
  const { t } = useI18n();

  return (
    <>
      {capturing && (
        <KeybindRecorder
          currentChord={null}
          reservedChords={RESERVED_KEYBIND_CHORDS}
          canReset={false}
          bare
          onCommit={(chord) => {
            if (chord) setCaptured(chord);
            setCapturing(false);
          }}
          onReset={() => undefined}
          onCancel={() => setCapturing(false)}
        />
      )}
      {captured && (
        <div className="flex items-center gap-1">
          <ChordChips chord={captured} />
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("settings.keybinds.capture")}
            onClick={() => setCaptured(null)}
          >
            <X className="size-3.5" />
          </Button>
        </div>
      )}
    </>
  );
}
